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
  v_currency text;
  v_limit numeric;
  v_new_spent numeric;
  v_old_spent numeric;
  v_time_zone text;
  v_today date;
  v_new_default_currency text;
  v_old_default_currency text;
  v_daily_currency record;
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
  -- Preserve historical reminder and budget-alert dates for legacy accounts.
  -- New accounts store their resolved IANA zone in internationalization settings.
  v_time_zone := coalesce(v_time_zone, 'Asia/Jakarta');
  v_today := (pg_catalog.now() at time zone v_time_zone)::date;

  v_new_default_currency := coalesce(
    nullif(pg_catalog.upper(pg_catalog.btrim(p_new #>> '{settings,accountBaseCurrency}')), ''),
    nullif(pg_catalog.upper(pg_catalog.btrim(p_new #>> '{settings,currency}')), ''),
    'IDR'
  );
  v_old_default_currency := coalesce(
    nullif(pg_catalog.upper(pg_catalog.btrim(p_old #>> '{settings,accountBaseCurrency}')), ''),
    nullif(pg_catalog.upper(pg_catalog.btrim(p_old #>> '{settings,currency}')), ''),
    'IDR'
  );

  -- Category thresholds are evaluated only against transactions denominated
  -- in the budget's own currency. Legacy records fall back to their wallet
  -- currency, then the account's established base currency.
  for v_budget in
    select value from pg_catalog.jsonb_array_elements(
      case when pg_catalog.jsonb_typeof(p_new -> 'budgets') = 'array'
        then p_new -> 'budgets' else '[]'::jsonb end
    )
  loop
    if v_budget ->> 'active' = 'false' or v_budget ->> 'isArchived' = 'true' then continue; end if;
    v_category := pg_catalog.btrim(coalesce(v_budget ->> 'category', ''));
    v_month := coalesce(v_budget ->> 'month', v_budget ->> 'period', '');
    v_currency := coalesce(
      nullif(pg_catalog.upper(pg_catalog.btrim(v_budget ->> 'currencyCode')), ''),
      nullif(pg_catalog.upper(pg_catalog.btrim(v_budget ->> 'currency')), ''),
      v_new_default_currency
    );
    if v_category = '' or v_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then continue; end if;
    if coalesce(v_budget ->> 'limit', v_budget ->> 'amount', '') !~ '^[0-9]+([.][0-9]+)?$' then continue; end if;
    v_limit := coalesce(v_budget ->> 'limit', v_budget ->> 'amount')::numeric;
    if v_limit <= 0 then continue; end if;

    with tx_rows as (
      select tx.value,
        coalesce(
          nullif(pg_catalog.upper(pg_catalog.btrim(tx.value ->> 'currencyCode')), ''),
          wallet.currency_code,
          v_new_default_currency
        ) as currency_code
      from pg_catalog.jsonb_array_elements(case
        when pg_catalog.jsonb_typeof(p_new -> 'transactions') = 'array'
        then p_new -> 'transactions' else '[]'::jsonb end) tx(value)
      join lateral (
        select nullif(pg_catalog.upper(pg_catalog.btrim(w.value ->> 'currency')), '') as currency_code
        from pg_catalog.jsonb_array_elements(case
          when pg_catalog.jsonb_typeof(p_new -> 'wallets') = 'array'
          then p_new -> 'wallets' else '[]'::jsonb end) w(value)
        where w.value ->> 'id' = tx.value ->> 'walletId'
        limit 1
      ) wallet on true
    )
    select coalesce(sum(case when tx.value ->> 'amount' ~ '^[0-9]+([.][0-9]+)?$'
      then (tx.value ->> 'amount')::numeric else 0 end), 0)
    into v_new_spent
    from tx_rows tx
    where tx.currency_code = v_currency
      and tx.value ->> 'type' = 'expense'
      and tx.value ->> 'category' = v_category
      and nullif(tx.value ->> 'walletId', '') is not null
      and coalesce(pg_catalog.lower(tx.value ->> 'status'), 'completed') not in ('void','voided','cancelled','canceled','deleted','rejected','pending')
      and tx.value ->> 'deleted' is distinct from 'true'
      and tx.value ->> 'voided' is distinct from 'true'
      and tx.value ->> 'isDeleted' is distinct from 'true'
      and tx.value ->> 'isCancelled' is distinct from 'true'
      and tx.value ->> 'cancelled' is distinct from 'true'
      and private.yufa_try_date(tx.value ->> 'date') is not null
      and pg_catalog.to_char(private.yufa_try_date(tx.value ->> 'date'), 'YYYY-MM') = v_month;

    with tx_rows as (
      select tx.value,
        coalesce(
          nullif(pg_catalog.upper(pg_catalog.btrim(tx.value ->> 'currencyCode')), ''),
          wallet.currency_code,
          v_old_default_currency
        ) as currency_code
      from pg_catalog.jsonb_array_elements(case
        when pg_catalog.jsonb_typeof(p_old -> 'transactions') = 'array'
        then p_old -> 'transactions' else '[]'::jsonb end) tx(value)
      join lateral (
        select nullif(pg_catalog.upper(pg_catalog.btrim(w.value ->> 'currency')), '') as currency_code
        from pg_catalog.jsonb_array_elements(case
          when pg_catalog.jsonb_typeof(p_old -> 'wallets') = 'array'
          then p_old -> 'wallets' else '[]'::jsonb end) w(value)
        where w.value ->> 'id' = tx.value ->> 'walletId'
        limit 1
      ) wallet on true
    )
    select coalesce(sum(case when tx.value ->> 'amount' ~ '^[0-9]+([.][0-9]+)?$'
      then (tx.value ->> 'amount')::numeric else 0 end), 0)
    into v_old_spent
    from tx_rows tx
    where tx.currency_code = v_currency
      and tx.value ->> 'type' = 'expense'
      and tx.value ->> 'category' = v_category
      and nullif(tx.value ->> 'walletId', '') is not null
      and coalesce(pg_catalog.lower(tx.value ->> 'status'), 'completed') not in ('void','voided','cancelled','canceled','deleted','rejected','pending')
      and tx.value ->> 'deleted' is distinct from 'true'
      and tx.value ->> 'voided' is distinct from 'true'
      and tx.value ->> 'isDeleted' is distinct from 'true'
      and tx.value ->> 'isCancelled' is distinct from 'true'
      and tx.value ->> 'cancelled' is distinct from 'true'
      and private.yufa_try_date(tx.value ->> 'date') is not null
      and pg_catalog.to_char(private.yufa_try_date(tx.value ->> 'date'), 'YYYY-MM') = v_month;

    if v_new_spent >= v_limit and v_old_spent < v_limit then
      return 'Anggaran ' || pg_catalog.left(pg_catalog.regexp_replace(v_category, '[[:cntrl:]]', '', 'g'), 40) || ' terlampaui';
    elsif v_new_spent >= v_limit * 0.8 and v_old_spent < v_limit * 0.8 then
      return 'Anggaran ' || pg_catalog.left(pg_catalog.regexp_replace(v_category, '[[:cntrl:]]', '', 'g'), 40) || ' mendekati batas';
    end if;
  end loop;

  -- Daily limits and spending are evaluated independently per currency. This
  -- prevents, for example, MAD expenses from consuming an IDR or USD budget.
  v_days_in_month := extract(day from (
    pg_catalog.date_trunc('month', v_today::timestamp) + interval '1 month' - interval '1 day'
  ))::integer;

  if v_days_in_month > 0 then
    for v_daily_currency in
      with budget_rows as (
        select
          coalesce(
            nullif(pg_catalog.upper(pg_catalog.btrim(b.value ->> 'currencyCode')), ''),
            nullif(pg_catalog.upper(pg_catalog.btrim(b.value ->> 'currency')), ''),
            v_new_default_currency
          ) as currency_code,
          coalesce(nullif(b.value ->> 'month', ''), nullif(b.value ->> 'period', ''),
            pg_catalog.to_char(v_today, 'YYYY-MM')) as budget_month,
          case
            when coalesce(b.value ->> 'limit', b.value ->> 'amount', '') ~ '^[0-9]+([.][0-9]+)?$'
            then coalesce(b.value ->> 'limit', b.value ->> 'amount')::numeric
            else 0
          end as monthly_limit
        from pg_catalog.jsonb_array_elements(case
          when pg_catalog.jsonb_typeof(p_new -> 'budgets') = 'array'
          then p_new -> 'budgets' else '[]'::jsonb end) b(value)
        where b.value ->> 'active' is distinct from 'false'
          and b.value ->> 'isArchived' is distinct from 'true'
      )
      select currency_code, sum(monthly_limit) as monthly_limit
      from budget_rows
      where budget_month = pg_catalog.to_char(v_today, 'YYYY-MM')
        and monthly_limit > 0
      group by currency_code
      order by currency_code
    loop
      v_daily_limit := v_daily_currency.monthly_limit / v_days_in_month;

      with tx_rows as (
        select tx.value,
          coalesce(
            nullif(pg_catalog.upper(pg_catalog.btrim(tx.value ->> 'currencyCode')), ''),
            wallet.currency_code,
            v_new_default_currency
          ) as currency_code
        from pg_catalog.jsonb_array_elements(case
          when pg_catalog.jsonb_typeof(p_new -> 'transactions') = 'array'
          then p_new -> 'transactions' else '[]'::jsonb end) tx(value)
        join lateral (
          select nullif(pg_catalog.upper(pg_catalog.btrim(w.value ->> 'currency')), '') as currency_code
          from pg_catalog.jsonb_array_elements(case
            when pg_catalog.jsonb_typeof(p_new -> 'wallets') = 'array'
            then p_new -> 'wallets' else '[]'::jsonb end) w(value)
          where w.value ->> 'id' = tx.value ->> 'walletId'
          limit 1
        ) wallet on true
      )
      select coalesce(sum(case
        when tx.value ->> 'type' = 'expense' and tx.value ->> 'amount' ~ '^[0-9]+([.][0-9]+)?$'
          then (tx.value ->> 'amount')::numeric
        when tx.value ->> 'type' = 'transfer' and tx.value ->> 'adminFee' ~ '^[0-9]+([.][0-9]+)?$'
          then (tx.value ->> 'adminFee')::numeric
        else 0 end), 0)
      into v_new_daily_spent
      from tx_rows tx
      where tx.currency_code = v_daily_currency.currency_code
        and private.yufa_try_date(tx.value ->> 'date') = v_today
        and nullif(tx.value ->> 'walletId', '') is not null
        and coalesce(pg_catalog.lower(tx.value ->> 'status'), 'completed') not in ('void','voided','cancelled','canceled','deleted','rejected','pending')
        and tx.value ->> 'deleted' is distinct from 'true'
        and tx.value ->> 'voided' is distinct from 'true'
        and tx.value ->> 'isDeleted' is distinct from 'true'
      and tx.value ->> 'isCancelled' is distinct from 'true'
      and tx.value ->> 'cancelled' is distinct from 'true'
        and (
          tx.value ->> 'type' <> 'transfer'
          or exists (
            select 1
            from pg_catalog.jsonb_array_elements(case
              when pg_catalog.jsonb_typeof(p_new -> 'wallets') = 'array'
              then p_new -> 'wallets' else '[]'::jsonb end) to_wallet(value)
            where to_wallet.value ->> 'id' = tx.value ->> 'toWalletId'
          )
        )
        and (tx.value ->> 'type' = 'expense' or
          (tx.value ->> 'type' = 'transfer'
            and nullif(tx.value ->> 'toWalletId', '') is not null
            and tx.value ->> 'toWalletId' <> tx.value ->> 'walletId'));

      with tx_rows as (
        select tx.value,
          coalesce(
            nullif(pg_catalog.upper(pg_catalog.btrim(tx.value ->> 'currencyCode')), ''),
            wallet.currency_code,
            v_old_default_currency
          ) as currency_code
        from pg_catalog.jsonb_array_elements(case
          when pg_catalog.jsonb_typeof(p_old -> 'transactions') = 'array'
          then p_old -> 'transactions' else '[]'::jsonb end) tx(value)
        join lateral (
          select nullif(pg_catalog.upper(pg_catalog.btrim(w.value ->> 'currency')), '') as currency_code
          from pg_catalog.jsonb_array_elements(case
            when pg_catalog.jsonb_typeof(p_old -> 'wallets') = 'array'
            then p_old -> 'wallets' else '[]'::jsonb end) w(value)
          where w.value ->> 'id' = tx.value ->> 'walletId'
          limit 1
        ) wallet on true
      )
      select coalesce(sum(case
        when tx.value ->> 'type' = 'expense' and tx.value ->> 'amount' ~ '^[0-9]+([.][0-9]+)?$'
          then (tx.value ->> 'amount')::numeric
        when tx.value ->> 'type' = 'transfer' and tx.value ->> 'adminFee' ~ '^[0-9]+([.][0-9]+)?$'
          then (tx.value ->> 'adminFee')::numeric
        else 0 end), 0)
      into v_old_daily_spent
      from tx_rows tx
      where tx.currency_code = v_daily_currency.currency_code
        and private.yufa_try_date(tx.value ->> 'date') = v_today
        and nullif(tx.value ->> 'walletId', '') is not null
        and coalesce(pg_catalog.lower(tx.value ->> 'status'), 'completed') not in ('void','voided','cancelled','canceled','deleted','rejected','pending')
        and tx.value ->> 'deleted' is distinct from 'true'
        and tx.value ->> 'voided' is distinct from 'true'
        and tx.value ->> 'isDeleted' is distinct from 'true'
      and tx.value ->> 'isCancelled' is distinct from 'true'
      and tx.value ->> 'cancelled' is distinct from 'true'
        and (
          tx.value ->> 'type' <> 'transfer'
          or exists (
            select 1
            from pg_catalog.jsonb_array_elements(case
              when pg_catalog.jsonb_typeof(p_old -> 'wallets') = 'array'
              then p_old -> 'wallets' else '[]'::jsonb end) to_wallet(value)
            where to_wallet.value ->> 'id' = tx.value ->> 'toWalletId'
          )
        )
        and (tx.value ->> 'type' = 'expense' or
          (tx.value ->> 'type' = 'transfer'
            and nullif(tx.value ->> 'toWalletId', '') is not null
            and tx.value ->> 'toWalletId' <> tx.value ->> 'walletId'));

      if v_new_daily_spent > v_daily_limit and v_old_daily_spent <= v_daily_limit then
        return 'Anggaran harian terlampaui';
      elsif v_new_daily_spent >= v_daily_limit * 0.8 and v_old_daily_spent < v_daily_limit * 0.8 then
        return 'Pengeluaran hari ini mendekati batas anggaran harian';
      end if;
    end loop;
  end if;

  return null;
end;
$function$;

revoke all on function private.yufa_budget_transition_label(jsonb, jsonb) from public, anon, authenticated;
