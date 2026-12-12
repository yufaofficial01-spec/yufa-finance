-- Make daily and category budget threshold notifications respect the account IANA time zone.
-- Additive and backward-compatible: no budget, transaction, or activity rows are rewritten.

create or replace function private.yufa_budget_transition_label(p_old jsonb, p_new jsonb)
returns text
language plpgsql
stable
set search_path = ''
as $function$
declare
  v_budget jsonb;
  v_category text;
  v_month text;
  v_limit numeric;
  v_new_spent numeric;
  v_old_spent numeric;
  v_time_zone text;
  v_today date;
  v_monthly_limit numeric;
  v_daily_limit numeric;
  v_days_in_month integer;
  v_new_daily_spent numeric;
  v_old_daily_spent numeric;
begin
  select z.name into v_time_zone
  from pg_catalog.pg_timezone_names z
  where z.name = nullif(pg_catalog.btrim(
    p_new #>> '{settings,internationalization,timezone}'
  ), '')
  limit 1;
  v_time_zone := coalesce(v_time_zone, 'Asia/Jakarta');
  v_today := (pg_catalog.now() at time zone v_time_zone)::date;

  for v_budget in
    select value from pg_catalog.jsonb_array_elements(
      case when pg_catalog.jsonb_typeof(p_new -> 'budgets') = 'array'
        then p_new -> 'budgets' else '[]'::jsonb end
    )
  loop
    if v_budget ->> 'active' = 'false' or v_budget ->> 'isArchived' = 'true' then continue; end if;
    v_category := pg_catalog.btrim(coalesce(v_budget ->> 'category', ''));
    v_month := coalesce(v_budget ->> 'month', v_budget ->> 'period', '');
    if v_category = '' or v_month !~ '^[0-9]{4}-[0-9]{2}$' then continue; end if;
    if coalesce(v_budget ->> 'limit', v_budget ->> 'amount', '') !~ '^[0-9]+([.][0-9]+)?$' then continue; end if;
    v_limit := coalesce(v_budget ->> 'limit', v_budget ->> 'amount')::numeric;
    if v_limit <= 0 then continue; end if;

    select coalesce(sum(case when tx.value ->> 'amount' ~ '^[0-9]+([.][0-9]+)?$'
      then (tx.value ->> 'amount')::numeric else 0 end), 0)
    into v_new_spent
    from pg_catalog.jsonb_array_elements(case when pg_catalog.jsonb_typeof(p_new -> 'transactions') = 'array'
      then p_new -> 'transactions' else '[]'::jsonb end) tx(value)
    where tx.value ->> 'type' = 'expense' and tx.value ->> 'category' = v_category
      and nullif(tx.value ->> 'walletId', '') is not null
      and coalesce(pg_catalog.lower(tx.value ->> 'status'), '') not in ('void','cancelled','canceled','deleted','rejected','pending')
      and tx.value ->> 'deleted' is distinct from 'true'
      and tx.value ->> 'voided' is distinct from 'true'
      and tx.value ->> 'isDeleted' is distinct from 'true'
      and pg_catalog.left(coalesce(tx.value ->> 'date', ''), 7) = v_month;

    select coalesce(sum(case when tx.value ->> 'amount' ~ '^[0-9]+([.][0-9]+)?$'
      then (tx.value ->> 'amount')::numeric else 0 end), 0)
    into v_old_spent
    from pg_catalog.jsonb_array_elements(case when pg_catalog.jsonb_typeof(p_old -> 'transactions') = 'array'
      then p_old -> 'transactions' else '[]'::jsonb end) tx(value)
    where tx.value ->> 'type' = 'expense' and tx.value ->> 'category' = v_category
      and nullif(tx.value ->> 'walletId', '') is not null
      and coalesce(pg_catalog.lower(tx.value ->> 'status'), '') not in ('void','cancelled','canceled','deleted','rejected','pending')
      and tx.value ->> 'deleted' is distinct from 'true'
      and tx.value ->> 'voided' is distinct from 'true'
      and tx.value ->> 'isDeleted' is distinct from 'true'
      and pg_catalog.left(coalesce(tx.value ->> 'date', ''), 7) = v_month;

    if v_new_spent >= v_limit and v_old_spent < v_limit then
      return 'Anggaran ' || pg_catalog.left(pg_catalog.regexp_replace(v_category, '[[:cntrl:]]', '', 'g'), 40) || ' terlampaui';
    elsif v_new_spent >= v_limit * 0.8 and v_old_spent < v_limit * 0.8 then
      return 'Anggaran ' || pg_catalog.left(pg_catalog.regexp_replace(v_category, '[[:cntrl:]]', '', 'g'), 40) || ' mendekati batas';
    end if;
  end loop;

  select coalesce(sum(case when coalesce(b.value ->> 'limit', b.value ->> 'amount', '') ~ '^[0-9]+([.][0-9]+)?$'
    then coalesce(b.value ->> 'limit', b.value ->> 'amount')::numeric else 0 end), 0)
  into v_monthly_limit
  from pg_catalog.jsonb_array_elements(case when pg_catalog.jsonb_typeof(p_new -> 'budgets') = 'array'
    then p_new -> 'budgets' else '[]'::jsonb end) b(value)
  where b.value ->> 'active' is distinct from 'false'
    and b.value ->> 'isArchived' is distinct from 'true'
    and coalesce(nullif(b.value ->> 'month', ''), nullif(b.value ->> 'period', ''), pg_catalog.to_char(v_today, 'YYYY-MM')) = pg_catalog.to_char(v_today, 'YYYY-MM');

  v_days_in_month := extract(day from (
    pg_catalog.date_trunc('month', v_today::timestamp) + interval '1 month' - interval '1 day'
  ))::integer;
  if v_monthly_limit > 0 and v_days_in_month > 0 then
    v_daily_limit := v_monthly_limit / v_days_in_month;
    select coalesce(sum(case
      when tx.value ->> 'type' = 'expense' and tx.value ->> 'amount' ~ '^[0-9]+([.][0-9]+)?$' then (tx.value ->> 'amount')::numeric
      when tx.value ->> 'type' = 'transfer' and tx.value ->> 'adminFee' ~ '^[0-9]+([.][0-9]+)?$' then (tx.value ->> 'adminFee')::numeric
      else 0 end), 0)
    into v_new_daily_spent
    from pg_catalog.jsonb_array_elements(case when pg_catalog.jsonb_typeof(p_new -> 'transactions') = 'array'
      then p_new -> 'transactions' else '[]'::jsonb end) tx(value)
    where private.yufa_try_date(tx.value ->> 'date') = v_today
      and nullif(tx.value ->> 'walletId', '') is not null
      and coalesce(pg_catalog.lower(tx.value ->> 'status'), '') not in ('void','cancelled','canceled','deleted','rejected','pending')
      and tx.value ->> 'deleted' is distinct from 'true'
      and tx.value ->> 'voided' is distinct from 'true'
      and tx.value ->> 'isDeleted' is distinct from 'true'
      and (tx.value ->> 'type' <> 'transfer' or
        (nullif(tx.value ->> 'toWalletId', '') is not null and tx.value ->> 'toWalletId' <> tx.value ->> 'walletId'));

    select coalesce(sum(case
      when tx.value ->> 'type' = 'expense' and tx.value ->> 'amount' ~ '^[0-9]+([.][0-9]+)?$' then (tx.value ->> 'amount')::numeric
      when tx.value ->> 'type' = 'transfer' and tx.value ->> 'adminFee' ~ '^[0-9]+([.][0-9]+)?$' then (tx.value ->> 'adminFee')::numeric
      else 0 end), 0)
    into v_old_daily_spent
    from pg_catalog.jsonb_array_elements(case when pg_catalog.jsonb_typeof(p_old -> 'transactions') = 'array'
      then p_old -> 'transactions' else '[]'::jsonb end) tx(value)
    where private.yufa_try_date(tx.value ->> 'date') = v_today
      and nullif(tx.value ->> 'walletId', '') is not null
      and coalesce(pg_catalog.lower(tx.value ->> 'status'), '') not in ('void','cancelled','canceled','deleted','rejected','pending')
      and tx.value ->> 'deleted' is distinct from 'true'
      and tx.value ->> 'voided' is distinct from 'true'
      and tx.value ->> 'isDeleted' is distinct from 'true'
      and (tx.value ->> 'type' <> 'transfer' or
        (nullif(tx.value ->> 'toWalletId', '') is not null and tx.value ->> 'toWalletId' <> tx.value ->> 'walletId'));

    if v_new_daily_spent > v_daily_limit and v_old_daily_spent <= v_daily_limit then
      return 'Anggaran harian terlampaui';
    elsif v_new_daily_spent >= v_daily_limit * 0.8 and v_old_daily_spent < v_daily_limit * 0.8 then
      return 'Pengeluaran hari ini mendekati batas anggaran harian';
    end if;
  end if;
  return null;
end;
$function$;


revoke all on function private.yufa_budget_transition_label(jsonb, jsonb) from public, anon, authenticated;
