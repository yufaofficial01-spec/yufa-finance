-- Detect budget threshold transitions using the same category/month/expense
-- relationship as the budget overview. Only fixed labels leave the database.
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
  v_today date := (pg_catalog.now() at time zone 'Asia/Jakarta')::date;
  v_monthly_limit numeric;
  v_daily_limit numeric;
  v_days_in_month integer;
  v_new_daily_spent numeric;
  v_old_daily_spent numeric;
begin
  for v_budget in
    select value from pg_catalog.jsonb_array_elements(
      case when pg_catalog.jsonb_typeof(p_new -> 'budgets') = 'array'
        then p_new -> 'budgets' else '[]'::jsonb end
    )
  loop
    if v_budget ->> 'active' = 'false' or v_budget ->> 'isArchived' = 'true' then
      continue;
    end if;
    v_category := pg_catalog.btrim(coalesce(v_budget ->> 'category', ''));
    v_month := coalesce(v_budget ->> 'month', v_budget ->> 'period', '');
    if v_category = '' or v_month !~ '^\d{4}-\d{2}$' then continue; end if;
    if coalesce(v_budget ->> 'limit', v_budget ->> 'amount', '') !~ '^\d+(\.\d+)?$' then continue; end if;
    v_limit := coalesce(v_budget ->> 'limit', v_budget ->> 'amount')::numeric;
    if v_limit <= 0 then continue; end if;

    select coalesce(sum(case when tx.value ->> 'amount' ~ '^\d+(\.\d+)?$'
      then (tx.value ->> 'amount')::numeric else 0 end), 0)
    into v_new_spent
    from pg_catalog.jsonb_array_elements(
      case when pg_catalog.jsonb_typeof(p_new -> 'transactions') = 'array'
        then p_new -> 'transactions' else '[]'::jsonb end
    ) tx(value)
    where tx.value ->> 'type' = 'expense'
      and tx.value ->> 'category' = v_category
      and nullif(tx.value ->> 'walletId', '') is not null
      and coalesce(pg_catalog.lower(tx.value ->> 'status'), '') not in ('void', 'cancelled', 'canceled', 'deleted', 'rejected', 'pending')
      and tx.value ->> 'deleted' is distinct from 'true'
      and tx.value ->> 'voided' is distinct from 'true'
      and tx.value ->> 'isDeleted' is distinct from 'true'
      and pg_catalog.left(coalesce(tx.value ->> 'date', ''), 7) = v_month;

    select coalesce(sum(case when tx.value ->> 'amount' ~ '^\d+(\.\d+)?$'
      then (tx.value ->> 'amount')::numeric else 0 end), 0)
    into v_old_spent
    from pg_catalog.jsonb_array_elements(
      case when pg_catalog.jsonb_typeof(p_old -> 'transactions') = 'array'
        then p_old -> 'transactions' else '[]'::jsonb end
    ) tx(value)
    where tx.value ->> 'type' = 'expense'
      and tx.value ->> 'category' = v_category
      and nullif(tx.value ->> 'walletId', '') is not null
      and coalesce(pg_catalog.lower(tx.value ->> 'status'), '') not in ('void', 'cancelled', 'canceled', 'deleted', 'rejected', 'pending')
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
  -- Also compare today's total spend against the daily envelope derived
  -- from active monthly budgets, matching calculateDailySpendingStatus().
  select coalesce(sum(case
    when coalesce(b.value ->> 'limit', b.value ->> 'amount', '') ~ '^[0-9]+([.][0-9]+)?(jsonb, jsonb) from public, anon, authenticated;

create or replace function private.yufa_enqueue_activity_push_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_device_id text;
  v_activity_label text := 'Aktivitas umum YUFA Finance diperbarui';
  v_new_items jsonb := '[]'::jsonb;
  v_old_items jsonb := '[]'::jsonb;
  v_new_count integer := 0;
  v_old_count integer := 0;
  v_new_transaction jsonb;
  v_changed_record jsonb;
  v_budget_alert_label text;
begin
  if auth.uid() is null or auth.uid() <> new.user_id then
    return new;
  end if;

  if tg_op = 'UPDATE' and
     new.state is not distinct from old.state and
     new.reports is not distinct from old.reports and
     new.onboarding_complete is not distinct from old.onboarding_complete then
    return new;
  end if;

  if (new.state #> '{settings,notificationsEnabled}') = 'false'::jsonb then
    return new;
  end if;

  v_device_id := private.yufa_current_device_id();
  if v_device_id is null or new.revision is null or new.revision < 1 then
    return new;
  end if;

  if tg_op = 'INSERT' then
    v_activity_label := 'Data awal akun berhasil disimpan';
  else
    v_new_items := case
      when pg_catalog.jsonb_typeof(new.state -> 'transactions') = 'array'
        then new.state -> 'transactions'
      else '[]'::jsonb
    end;
    v_old_items := case
      when pg_catalog.jsonb_typeof(old.state -> 'transactions') = 'array'
        then old.state -> 'transactions'
      else '[]'::jsonb
    end;

    if new.state -> 'transactions' is distinct from old.state -> 'transactions' then
      v_new_count := pg_catalog.jsonb_array_length(v_new_items);
      v_old_count := pg_catalog.jsonb_array_length(v_old_items);

      if v_new_count > v_old_count then
        select item.value into v_new_transaction
        from pg_catalog.jsonb_array_elements(v_new_items) with ordinality as item(value, ordinality)
        where not exists (
          select 1
          from pg_catalog.jsonb_array_elements(v_old_items) as previous(value)
          where previous.value ->> 'id' = item.value ->> 'id'
        )
        order by item.ordinality desc
        limit 1;

        v_activity_label := case v_new_transaction ->> 'type'
          when 'income' then 'Pemasukan baru berhasil dicatat'
          when 'expense' then 'Pengeluaran baru berhasil dicatat'
          when 'transfer' then 'Transfer antar-dompet berhasil dicatat'
          else 'Transaksi baru berhasil dicatat'
        end;
        if nullif(pg_catalog.btrim(v_new_transaction ->> 'category'), '') is not null then
          v_activity_label := v_activity_label || ' · ' ||
            pg_catalog.left(pg_catalog.regexp_replace(v_new_transaction ->> 'category', '[[:cntrl:]]', '', 'g'), 40);
        end if;
      elsif v_new_count < v_old_count then
        v_activity_label := 'Transaksi berhasil dihapus';
      else
        select item.value into v_changed_record
        from pg_catalog.jsonb_array_elements(v_new_items) item(value)
        join pg_catalog.jsonb_array_elements(v_old_items) previous(value)
          on previous.value ->> 'id' = item.value ->> 'id'
        where item.value is distinct from previous.value
        limit 1;
        v_activity_label := case v_changed_record ->> 'type'
          when 'income' then 'Pemasukan diperbarui'
          when 'expense' then 'Pengeluaran diperbarui'
          when 'transfer' then 'Transfer diperbarui'
          else 'Transaksi diperbarui'
        end;
        if nullif(pg_catalog.btrim(v_changed_record ->> 'category'), '') is not null then
          v_activity_label := v_activity_label || ' · ' ||
            pg_catalog.left(pg_catalog.regexp_replace(v_changed_record ->> 'category', '[[:cntrl:]]', '', 'g'), 40);
        end if;
      end if;
    elsif new.state -> 'calendarAgendas' is distinct from old.state -> 'calendarAgendas' then
      v_new_count := case
        when pg_catalog.jsonb_typeof(new.state -> 'calendarAgendas') = 'array'
          then pg_catalog.jsonb_array_length(new.state -> 'calendarAgendas')
        else 0
      end;
      v_old_count := case
        when pg_catalog.jsonb_typeof(old.state -> 'calendarAgendas') = 'array'
          then pg_catalog.jsonb_array_length(old.state -> 'calendarAgendas')
        else 0
      end;
      v_activity_label := case
        when v_new_count > v_old_count then 'Agenda berhasil ditambahkan'
        when v_new_count < v_old_count then 'Agenda berhasil dihapus'
        else 'Agenda berhasil diperbarui'
      end;
      select item.value into v_changed_record
      from pg_catalog.jsonb_array_elements(
        case when pg_catalog.jsonb_typeof(new.state -> 'calendarAgendas') = 'array'
          then new.state -> 'calendarAgendas' else '[]'::jsonb end
      ) item(value)
      where not exists (
        select 1 from pg_catalog.jsonb_array_elements(
          case when pg_catalog.jsonb_typeof(old.state -> 'calendarAgendas') = 'array'
            then old.state -> 'calendarAgendas' else '[]'::jsonb end
        ) previous(value)
        where previous.value ->> 'id' = item.value ->> 'id'
          and previous.value is not distinct from item.value
      )
      limit 1;
      if nullif(pg_catalog.btrim(v_changed_record ->> 'title'), '') is not null then
        v_activity_label := v_activity_label || ' · ' ||
          pg_catalog.left(pg_catalog.regexp_replace(v_changed_record ->> 'title', '[[:cntrl:]]', '', 'g'), 40);
      end if;
    elsif new.state -> 'wallets' is distinct from old.state -> 'wallets' then
      select item.value into v_changed_record
      from pg_catalog.jsonb_array_elements(
        case when pg_catalog.jsonb_typeof(new.state -> 'wallets') = 'array'
          then new.state -> 'wallets' else '[]'::jsonb end
      ) item(value)
      where not exists (
        select 1 from pg_catalog.jsonb_array_elements(
          case when pg_catalog.jsonb_typeof(old.state -> 'wallets') = 'array'
            then old.state -> 'wallets' else '[]'::jsonb end
        ) previous(value)
        where previous.value ->> 'id' = item.value ->> 'id'
          and previous.value is not distinct from item.value
      )
      limit 1;
      v_activity_label := 'Dompet diperbarui';
      if nullif(pg_catalog.btrim(v_changed_record ->> 'name'), '') is not null then
        v_activity_label := v_activity_label || ' · ' ||
          pg_catalog.left(pg_catalog.regexp_replace(v_changed_record ->> 'name', '[[:cntrl:]]', '', 'g'), 40);
      end if;
    elsif new.state -> 'debts' is distinct from old.state -> 'debts' then
      v_new_count := case when pg_catalog.jsonb_typeof(new.state -> 'debts') = 'array'
        then pg_catalog.jsonb_array_length(new.state -> 'debts') else 0 end;
      v_old_count := case when pg_catalog.jsonb_typeof(old.state -> 'debts') = 'array'
        then pg_catalog.jsonb_array_length(old.state -> 'debts') else 0 end;
      select item.value into v_changed_record
      from pg_catalog.jsonb_array_elements(
        case when pg_catalog.jsonb_typeof(new.state -> 'debts') = 'array'
          then new.state -> 'debts' else '[]'::jsonb end
      ) item(value)
      where not exists (
        select 1 from pg_catalog.jsonb_array_elements(
          case when pg_catalog.jsonb_typeof(old.state -> 'debts') = 'array'
            then old.state -> 'debts' else '[]'::jsonb end
        ) previous(value)
        where previous.value ->> 'id' = item.value ->> 'id'
          and previous.value is not distinct from item.value
      )
      limit 1;
      v_activity_label := case
        when v_changed_record ->> 'kind' = 'receivable' and v_new_count > v_old_count then 'Piutang baru ditambahkan'
        when v_changed_record ->> 'kind' = 'receivable' then 'Data piutang diperbarui'
        when v_new_count > v_old_count then 'Utang baru ditambahkan'
        else 'Data utang diperbarui'
      end;
      if nullif(pg_catalog.btrim(v_changed_record ->> 'counterparty'), '') is not null then
        v_activity_label := v_activity_label || ' · ' ||
          pg_catalog.left(pg_catalog.regexp_replace(v_changed_record ->> 'counterparty', '[[:cntrl:]]', '', 'g'), 40);
      end if;
    elsif new.state -> 'budgets' is distinct from old.state -> 'budgets' then
      select item.value into v_changed_record
      from pg_catalog.jsonb_array_elements(
        case when pg_catalog.jsonb_typeof(new.state -> 'budgets') = 'array'
          then new.state -> 'budgets' else '[]'::jsonb end
      ) item(value)
      where not exists (
        select 1 from pg_catalog.jsonb_array_elements(
          case when pg_catalog.jsonb_typeof(old.state -> 'budgets') = 'array'
            then old.state -> 'budgets' else '[]'::jsonb end
        ) previous(value)
        where previous.value ->> 'id' = item.value ->> 'id'
          and previous.value is not distinct from item.value
      )
      limit 1;
      v_activity_label := 'Anggaran diperbarui';
      if nullif(pg_catalog.btrim(v_changed_record ->> 'category'), '') is not null then
        v_activity_label := v_activity_label || ' · ' ||
          pg_catalog.left(pg_catalog.regexp_replace(v_changed_record ->> 'category', '[[:cntrl:]]', '', 'g'), 40);
      end if;
    elsif new.state -> 'bills' is distinct from old.state -> 'bills' then
      v_new_count := case when pg_catalog.jsonb_typeof(new.state -> 'bills') = 'array'
        then pg_catalog.jsonb_array_length(new.state -> 'bills') else 0 end;
      v_old_count := case when pg_catalog.jsonb_typeof(old.state -> 'bills') = 'array'
        then pg_catalog.jsonb_array_length(old.state -> 'bills') else 0 end;
      select item.value into v_changed_record
      from pg_catalog.jsonb_array_elements(
        case when pg_catalog.jsonb_typeof(new.state -> 'bills') = 'array'
          then new.state -> 'bills' else '[]'::jsonb end
      ) item(value)
      where not exists (
        select 1 from pg_catalog.jsonb_array_elements(
          case when pg_catalog.jsonb_typeof(old.state -> 'bills') = 'array'
            then old.state -> 'bills' else '[]'::jsonb end
        ) previous(value)
        where previous.value ->> 'id' = item.value ->> 'id'
          and previous.value is not distinct from item.value
      )
      limit 1;
      v_activity_label := case when v_new_count > v_old_count then 'Tagihan rutin baru ditambahkan' else 'Tagihan rutin diperbarui' end;
      if nullif(pg_catalog.btrim(v_changed_record ->> 'title'), '') is not null then
        v_activity_label := v_activity_label || ' · ' ||
          pg_catalog.left(pg_catalog.regexp_replace(v_changed_record ->> 'title', '[[:cntrl:]]', '', 'g'), 40);
      end if;
    elsif new.state -> 'dreams' is distinct from old.state -> 'dreams' then
      select item.value into v_changed_record
      from pg_catalog.jsonb_array_elements(
        case when pg_catalog.jsonb_typeof(new.state -> 'dreams') = 'array'
          then new.state -> 'dreams' else '[]'::jsonb end
      ) item(value)
      where not exists (
        select 1 from pg_catalog.jsonb_array_elements(
          case when pg_catalog.jsonb_typeof(old.state -> 'dreams') = 'array'
            then old.state -> 'dreams' else '[]'::jsonb end
        ) previous(value)
        where previous.value ->> 'id' = item.value ->> 'id'
          and previous.value is not distinct from item.value
      )
      limit 1;
      v_activity_label := 'Target impian diperbarui';
      if nullif(pg_catalog.btrim(v_changed_record ->> 'title'), '') is not null then
        v_activity_label := v_activity_label || ' · ' ||
          pg_catalog.left(pg_catalog.regexp_replace(v_changed_record ->> 'title', '[[:cntrl:]]', '', 'g'), 40);
      end if;
    elsif new.state -> 'customCategories' is distinct from old.state -> 'customCategories' then
      select item.value into v_changed_record
      from pg_catalog.jsonb_array_elements(
        case when pg_catalog.jsonb_typeof(new.state -> 'customCategories') = 'array'
          then new.state -> 'customCategories' else '[]'::jsonb end
      ) item(value)
      where not exists (
        select 1 from pg_catalog.jsonb_array_elements(
          case when pg_catalog.jsonb_typeof(old.state -> 'customCategories') = 'array'
            then old.state -> 'customCategories' else '[]'::jsonb end
        ) previous(value)
        where previous.value ->> 'id' = item.value ->> 'id'
          and previous.value is not distinct from item.value
      )
      limit 1;
      v_activity_label := 'Kategori transaksi diperbarui';
      if nullif(pg_catalog.btrim(v_changed_record ->> 'name'), '') is not null then
        v_activity_label := v_activity_label || ' · ' ||
          pg_catalog.left(pg_catalog.regexp_replace(v_changed_record ->> 'name', '[[:cntrl:]]', '', 'g'), 40);
      end if;
    elsif new.state -> 'investmentQuotes' is distinct from old.state -> 'investmentQuotes' then
      v_activity_label := 'Data referensi investasi berhasil diperbarui';
    elsif new.state -> 'profile' is distinct from old.state -> 'profile' then
      v_activity_label := 'Profil akun berhasil diperbarui';
    elsif new.state -> 'settings' is distinct from old.state -> 'settings' then
      v_activity_label := 'Pengaturan akun berhasil diperbarui';
    elsif new.state -> 'ui' is distinct from old.state -> 'ui' then
      v_activity_label := 'Preferensi tampilan berhasil diperbarui';
    elsif new.state -> 'meta' is distinct from old.state -> 'meta' then
      v_activity_label := 'Data aplikasi berhasil disinkronkan';
    elsif new.state -> 'license' is distinct from old.state -> 'license' then
      v_activity_label := 'Status lisensi aplikasi diperbarui';
    elsif new.reports is distinct from old.reports then
      v_activity_label := 'Laporan keuangan berhasil diperbarui';
    elsif new.onboarding_complete is distinct from old.onboarding_complete then
      v_activity_label := 'Pengaturan awal akun berhasil diperbarui';
    end if;
    if new.state -> 'transactions' is distinct from old.state -> 'transactions'
       or new.state -> 'budgets' is distinct from old.state -> 'budgets' then
      v_budget_alert_label := private.yufa_budget_transition_label(old.state, new.state);
      if v_budget_alert_label is not null then
        v_activity_label := v_budget_alert_label;
      end if;
    end if;
  end if;

  insert into public.yufa_activity_push_events(user_id, source_device_id, revision, activity_label)
  values (new.user_id, v_device_id, new.revision, v_activity_label)
  on conflict (user_id, revision) do nothing;

  return new;
end;
$function$;
revoke all on function private.yufa_enqueue_activity_push_event() from public, anon, authenticated;

      then coalesce(b.value ->> 'limit', b.value ->> 'amount')::numeric
    else 0 end), 0)
  into v_monthly_limit
  from pg_catalog.jsonb_array_elements(
    case when pg_catalog.jsonb_typeof(p_new -> 'budgets') = 'array'
      then p_new -> 'budgets' else '[]'::jsonb end
  ) b(value)
  where b.value ->> 'active' is distinct from 'false'
    and b.value ->> 'isArchived' is distinct from 'true'
    and coalesce(nullif(b.value ->> 'month', ''), nullif(b.value ->> 'period', ''), pg_catalog.to_char(v_today, 'YYYY-MM')) = pg_catalog.to_char(v_today, 'YYYY-MM');

  v_days_in_month := extract(day from (
    pg_catalog.date_trunc('month', v_today::timestamp) + interval '1 month' - interval '1 day'
  ))::integer;
  if v_monthly_limit > 0 and v_days_in_month > 0 then
    v_daily_limit := v_monthly_limit / v_days_in_month;
    select coalesce(sum(case
      when tx.value ->> 'type' = 'expense' and tx.value ->> 'amount' ~ '^[0-9]+([.][0-9]+)?(jsonb, jsonb) from public, anon, authenticated;

create or replace function private.yufa_enqueue_activity_push_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_device_id text;
  v_activity_label text := 'Aktivitas umum YUFA Finance diperbarui';
  v_new_items jsonb := '[]'::jsonb;
  v_old_items jsonb := '[]'::jsonb;
  v_new_count integer := 0;
  v_old_count integer := 0;
  v_new_transaction jsonb;
  v_changed_record jsonb;
  v_budget_alert_label text;
begin
  if auth.uid() is null or auth.uid() <> new.user_id then
    return new;
  end if;

  if tg_op = 'UPDATE' and
     new.state is not distinct from old.state and
     new.reports is not distinct from old.reports and
     new.onboarding_complete is not distinct from old.onboarding_complete then
    return new;
  end if;

  if (new.state #> '{settings,notificationsEnabled}') = 'false'::jsonb then
    return new;
  end if;

  v_device_id := private.yufa_current_device_id();
  if v_device_id is null or new.revision is null or new.revision < 1 then
    return new;
  end if;

  if tg_op = 'INSERT' then
    v_activity_label := 'Data awal akun berhasil disimpan';
  else
    v_new_items := case
      when pg_catalog.jsonb_typeof(new.state -> 'transactions') = 'array'
        then new.state -> 'transactions'
      else '[]'::jsonb
    end;
    v_old_items := case
      when pg_catalog.jsonb_typeof(old.state -> 'transactions') = 'array'
        then old.state -> 'transactions'
      else '[]'::jsonb
    end;

    if new.state -> 'transactions' is distinct from old.state -> 'transactions' then
      v_new_count := pg_catalog.jsonb_array_length(v_new_items);
      v_old_count := pg_catalog.jsonb_array_length(v_old_items);

      if v_new_count > v_old_count then
        select item.value into v_new_transaction
        from pg_catalog.jsonb_array_elements(v_new_items) with ordinality as item(value, ordinality)
        where not exists (
          select 1
          from pg_catalog.jsonb_array_elements(v_old_items) as previous(value)
          where previous.value ->> 'id' = item.value ->> 'id'
        )
        order by item.ordinality desc
        limit 1;

        v_activity_label := case v_new_transaction ->> 'type'
          when 'income' then 'Pemasukan baru berhasil dicatat'
          when 'expense' then 'Pengeluaran baru berhasil dicatat'
          when 'transfer' then 'Transfer antar-dompet berhasil dicatat'
          else 'Transaksi baru berhasil dicatat'
        end;
        if nullif(pg_catalog.btrim(v_new_transaction ->> 'category'), '') is not null then
          v_activity_label := v_activity_label || ' · ' ||
            pg_catalog.left(pg_catalog.regexp_replace(v_new_transaction ->> 'category', '[[:cntrl:]]', '', 'g'), 40);
        end if;
      elsif v_new_count < v_old_count then
        v_activity_label := 'Transaksi berhasil dihapus';
      else
        select item.value into v_changed_record
        from pg_catalog.jsonb_array_elements(v_new_items) item(value)
        join pg_catalog.jsonb_array_elements(v_old_items) previous(value)
          on previous.value ->> 'id' = item.value ->> 'id'
        where item.value is distinct from previous.value
        limit 1;
        v_activity_label := case v_changed_record ->> 'type'
          when 'income' then 'Pemasukan diperbarui'
          when 'expense' then 'Pengeluaran diperbarui'
          when 'transfer' then 'Transfer diperbarui'
          else 'Transaksi diperbarui'
        end;
        if nullif(pg_catalog.btrim(v_changed_record ->> 'category'), '') is not null then
          v_activity_label := v_activity_label || ' · ' ||
            pg_catalog.left(pg_catalog.regexp_replace(v_changed_record ->> 'category', '[[:cntrl:]]', '', 'g'), 40);
        end if;
      end if;
    elsif new.state -> 'calendarAgendas' is distinct from old.state -> 'calendarAgendas' then
      v_new_count := case
        when pg_catalog.jsonb_typeof(new.state -> 'calendarAgendas') = 'array'
          then pg_catalog.jsonb_array_length(new.state -> 'calendarAgendas')
        else 0
      end;
      v_old_count := case
        when pg_catalog.jsonb_typeof(old.state -> 'calendarAgendas') = 'array'
          then pg_catalog.jsonb_array_length(old.state -> 'calendarAgendas')
        else 0
      end;
      v_activity_label := case
        when v_new_count > v_old_count then 'Agenda berhasil ditambahkan'
        when v_new_count < v_old_count then 'Agenda berhasil dihapus'
        else 'Agenda berhasil diperbarui'
      end;
    elsif new.state -> 'wallets' is distinct from old.state -> 'wallets' then
      v_activity_label := 'Data dompet berhasil diperbarui';
    elsif new.state -> 'debts' is distinct from old.state -> 'debts' then
      select item.value into v_changed_record
      from pg_catalog.jsonb_array_elements(
        case when pg_catalog.jsonb_typeof(new.state -> 'debts') = 'array'
          then new.state -> 'debts' else '[]'::jsonb end
      ) item(value)
      where not exists (
        select 1 from pg_catalog.jsonb_array_elements(
          case when pg_catalog.jsonb_typeof(old.state -> 'debts') = 'array'
            then old.state -> 'debts' else '[]'::jsonb end
        ) previous(value)
        where previous.value ->> 'id' = item.value ->> 'id'
          and previous.value is not distinct from item.value
      )
      limit 1;
      v_activity_label := case v_changed_record ->> 'kind'
        when 'receivable' then 'Data piutang diperbarui'
        else 'Data utang diperbarui'
      end;
      if nullif(pg_catalog.btrim(v_changed_record ->> 'counterparty'), '') is not null then
        v_activity_label := v_activity_label || ' · ' ||
          pg_catalog.left(pg_catalog.regexp_replace(v_changed_record ->> 'counterparty', '[[:cntrl:]]', '', 'g'), 40);
      end if;
    elsif new.state -> 'budgets' is distinct from old.state -> 'budgets' then
      v_activity_label := 'Anggaran berhasil diperbarui';
    elsif new.state -> 'bills' is distinct from old.state -> 'bills' then
      select item.value into v_changed_record
      from pg_catalog.jsonb_array_elements(
        case when pg_catalog.jsonb_typeof(new.state -> 'bills') = 'array'
          then new.state -> 'bills' else '[]'::jsonb end
      ) item(value)
      where not exists (
        select 1 from pg_catalog.jsonb_array_elements(
          case when pg_catalog.jsonb_typeof(old.state -> 'bills') = 'array'
            then old.state -> 'bills' else '[]'::jsonb end
        ) previous(value)
        where previous.value ->> 'id' = item.value ->> 'id'
          and previous.value is not distinct from item.value
      )
      limit 1;
      v_activity_label := 'Tagihan rutin diperbarui';
      if nullif(pg_catalog.btrim(v_changed_record ->> 'title'), '') is not null then
        v_activity_label := v_activity_label || ' · ' ||
          pg_catalog.left(pg_catalog.regexp_replace(v_changed_record ->> 'title', '[[:cntrl:]]', '', 'g'), 40);
      end if;
    elsif new.state -> 'dreams' is distinct from old.state -> 'dreams' then
      v_activity_label := 'Target impian berhasil diperbarui';
    elsif new.state -> 'customCategories' is distinct from old.state -> 'customCategories' then
      v_activity_label := 'Kategori transaksi berhasil diperbarui';
    elsif new.state -> 'investmentQuotes' is distinct from old.state -> 'investmentQuotes' then
      v_activity_label := 'Data referensi investasi berhasil diperbarui';
    elsif new.state -> 'profile' is distinct from old.state -> 'profile' then
      v_activity_label := 'Profil akun berhasil diperbarui';
    elsif new.state -> 'settings' is distinct from old.state -> 'settings' then
      v_activity_label := 'Pengaturan akun berhasil diperbarui';
    elsif new.state -> 'ui' is distinct from old.state -> 'ui' then
      v_activity_label := 'Preferensi tampilan berhasil diperbarui';
    elsif new.state -> 'meta' is distinct from old.state -> 'meta' then
      v_activity_label := 'Data aplikasi berhasil disinkronkan';
    elsif new.state -> 'license' is distinct from old.state -> 'license' then
      v_activity_label := 'Status lisensi aplikasi diperbarui';
    elsif new.reports is distinct from old.reports then
      v_activity_label := 'Laporan keuangan berhasil diperbarui';
    elsif new.onboarding_complete is distinct from old.onboarding_complete then
      v_activity_label := 'Pengaturan awal akun berhasil diperbarui';
    end if;
    if new.state -> 'transactions' is distinct from old.state -> 'transactions'
       or new.state -> 'budgets' is distinct from old.state -> 'budgets' then
      v_budget_alert_label := private.yufa_budget_transition_label(old.state, new.state);
      if v_budget_alert_label is not null then
        v_activity_label := v_budget_alert_label;
      end if;
    end if;
  end if;

  insert into public.yufa_activity_push_events(user_id, source_device_id, revision, activity_label)
  values (new.user_id, v_device_id, new.revision, v_activity_label)
  on conflict (user_id, revision) do nothing;

  return new;
end;
$function$;
revoke all on function private.yufa_enqueue_activity_push_event() from public, anon, authenticated;

        then (tx.value ->> 'amount')::numeric
      when tx.value ->> 'type' = 'transfer' and tx.value ->> 'adminFee' ~ '^[0-9]+([.][0-9]+)?(jsonb, jsonb) from public, anon, authenticated;

create or replace function private.yufa_enqueue_activity_push_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_device_id text;
  v_activity_label text := 'Aktivitas umum YUFA Finance diperbarui';
  v_new_items jsonb := '[]'::jsonb;
  v_old_items jsonb := '[]'::jsonb;
  v_new_count integer := 0;
  v_old_count integer := 0;
  v_new_transaction jsonb;
  v_changed_record jsonb;
  v_budget_alert_label text;
begin
  if auth.uid() is null or auth.uid() <> new.user_id then
    return new;
  end if;

  if tg_op = 'UPDATE' and
     new.state is not distinct from old.state and
     new.reports is not distinct from old.reports and
     new.onboarding_complete is not distinct from old.onboarding_complete then
    return new;
  end if;

  if (new.state #> '{settings,notificationsEnabled}') = 'false'::jsonb then
    return new;
  end if;

  v_device_id := private.yufa_current_device_id();
  if v_device_id is null or new.revision is null or new.revision < 1 then
    return new;
  end if;

  if tg_op = 'INSERT' then
    v_activity_label := 'Data awal akun berhasil disimpan';
  else
    v_new_items := case
      when pg_catalog.jsonb_typeof(new.state -> 'transactions') = 'array'
        then new.state -> 'transactions'
      else '[]'::jsonb
    end;
    v_old_items := case
      when pg_catalog.jsonb_typeof(old.state -> 'transactions') = 'array'
        then old.state -> 'transactions'
      else '[]'::jsonb
    end;

    if new.state -> 'transactions' is distinct from old.state -> 'transactions' then
      v_new_count := pg_catalog.jsonb_array_length(v_new_items);
      v_old_count := pg_catalog.jsonb_array_length(v_old_items);

      if v_new_count > v_old_count then
        select item.value into v_new_transaction
        from pg_catalog.jsonb_array_elements(v_new_items) with ordinality as item(value, ordinality)
        where not exists (
          select 1
          from pg_catalog.jsonb_array_elements(v_old_items) as previous(value)
          where previous.value ->> 'id' = item.value ->> 'id'
        )
        order by item.ordinality desc
        limit 1;

        v_activity_label := case v_new_transaction ->> 'type'
          when 'income' then 'Pemasukan baru berhasil dicatat'
          when 'expense' then 'Pengeluaran baru berhasil dicatat'
          when 'transfer' then 'Transfer antar-dompet berhasil dicatat'
          else 'Transaksi baru berhasil dicatat'
        end;
        if nullif(pg_catalog.btrim(v_new_transaction ->> 'category'), '') is not null then
          v_activity_label := v_activity_label || ' · ' ||
            pg_catalog.left(pg_catalog.regexp_replace(v_new_transaction ->> 'category', '[[:cntrl:]]', '', 'g'), 40);
        end if;
      elsif v_new_count < v_old_count then
        v_activity_label := 'Transaksi berhasil dihapus';
      else
        select item.value into v_changed_record
        from pg_catalog.jsonb_array_elements(v_new_items) item(value)
        join pg_catalog.jsonb_array_elements(v_old_items) previous(value)
          on previous.value ->> 'id' = item.value ->> 'id'
        where item.value is distinct from previous.value
        limit 1;
        v_activity_label := case v_changed_record ->> 'type'
          when 'income' then 'Pemasukan diperbarui'
          when 'expense' then 'Pengeluaran diperbarui'
          when 'transfer' then 'Transfer diperbarui'
          else 'Transaksi diperbarui'
        end;
        if nullif(pg_catalog.btrim(v_changed_record ->> 'category'), '') is not null then
          v_activity_label := v_activity_label || ' · ' ||
            pg_catalog.left(pg_catalog.regexp_replace(v_changed_record ->> 'category', '[[:cntrl:]]', '', 'g'), 40);
        end if;
      end if;
    elsif new.state -> 'calendarAgendas' is distinct from old.state -> 'calendarAgendas' then
      v_new_count := case
        when pg_catalog.jsonb_typeof(new.state -> 'calendarAgendas') = 'array'
          then pg_catalog.jsonb_array_length(new.state -> 'calendarAgendas')
        else 0
      end;
      v_old_count := case
        when pg_catalog.jsonb_typeof(old.state -> 'calendarAgendas') = 'array'
          then pg_catalog.jsonb_array_length(old.state -> 'calendarAgendas')
        else 0
      end;
      v_activity_label := case
        when v_new_count > v_old_count then 'Agenda berhasil ditambahkan'
        when v_new_count < v_old_count then 'Agenda berhasil dihapus'
        else 'Agenda berhasil diperbarui'
      end;
    elsif new.state -> 'wallets' is distinct from old.state -> 'wallets' then
      v_activity_label := 'Data dompet berhasil diperbarui';
    elsif new.state -> 'debts' is distinct from old.state -> 'debts' then
      select item.value into v_changed_record
      from pg_catalog.jsonb_array_elements(
        case when pg_catalog.jsonb_typeof(new.state -> 'debts') = 'array'
          then new.state -> 'debts' else '[]'::jsonb end
      ) item(value)
      where not exists (
        select 1 from pg_catalog.jsonb_array_elements(
          case when pg_catalog.jsonb_typeof(old.state -> 'debts') = 'array'
            then old.state -> 'debts' else '[]'::jsonb end
        ) previous(value)
        where previous.value ->> 'id' = item.value ->> 'id'
          and previous.value is not distinct from item.value
      )
      limit 1;
      v_activity_label := case v_changed_record ->> 'kind'
        when 'receivable' then 'Data piutang diperbarui'
        else 'Data utang diperbarui'
      end;
      if nullif(pg_catalog.btrim(v_changed_record ->> 'counterparty'), '') is not null then
        v_activity_label := v_activity_label || ' · ' ||
          pg_catalog.left(pg_catalog.regexp_replace(v_changed_record ->> 'counterparty', '[[:cntrl:]]', '', 'g'), 40);
      end if;
    elsif new.state -> 'budgets' is distinct from old.state -> 'budgets' then
      v_activity_label := 'Anggaran berhasil diperbarui';
    elsif new.state -> 'bills' is distinct from old.state -> 'bills' then
      select item.value into v_changed_record
      from pg_catalog.jsonb_array_elements(
        case when pg_catalog.jsonb_typeof(new.state -> 'bills') = 'array'
          then new.state -> 'bills' else '[]'::jsonb end
      ) item(value)
      where not exists (
        select 1 from pg_catalog.jsonb_array_elements(
          case when pg_catalog.jsonb_typeof(old.state -> 'bills') = 'array'
            then old.state -> 'bills' else '[]'::jsonb end
        ) previous(value)
        where previous.value ->> 'id' = item.value ->> 'id'
          and previous.value is not distinct from item.value
      )
      limit 1;
      v_activity_label := 'Tagihan rutin diperbarui';
      if nullif(pg_catalog.btrim(v_changed_record ->> 'title'), '') is not null then
        v_activity_label := v_activity_label || ' · ' ||
          pg_catalog.left(pg_catalog.regexp_replace(v_changed_record ->> 'title', '[[:cntrl:]]', '', 'g'), 40);
      end if;
    elsif new.state -> 'dreams' is distinct from old.state -> 'dreams' then
      v_activity_label := 'Target impian berhasil diperbarui';
    elsif new.state -> 'customCategories' is distinct from old.state -> 'customCategories' then
      v_activity_label := 'Kategori transaksi berhasil diperbarui';
    elsif new.state -> 'investmentQuotes' is distinct from old.state -> 'investmentQuotes' then
      v_activity_label := 'Data referensi investasi berhasil diperbarui';
    elsif new.state -> 'profile' is distinct from old.state -> 'profile' then
      v_activity_label := 'Profil akun berhasil diperbarui';
    elsif new.state -> 'settings' is distinct from old.state -> 'settings' then
      v_activity_label := 'Pengaturan akun berhasil diperbarui';
    elsif new.state -> 'ui' is distinct from old.state -> 'ui' then
      v_activity_label := 'Preferensi tampilan berhasil diperbarui';
    elsif new.state -> 'meta' is distinct from old.state -> 'meta' then
      v_activity_label := 'Data aplikasi berhasil disinkronkan';
    elsif new.state -> 'license' is distinct from old.state -> 'license' then
      v_activity_label := 'Status lisensi aplikasi diperbarui';
    elsif new.reports is distinct from old.reports then
      v_activity_label := 'Laporan keuangan berhasil diperbarui';
    elsif new.onboarding_complete is distinct from old.onboarding_complete then
      v_activity_label := 'Pengaturan awal akun berhasil diperbarui';
    end if;
    if new.state -> 'transactions' is distinct from old.state -> 'transactions'
       or new.state -> 'budgets' is distinct from old.state -> 'budgets' then
      v_budget_alert_label := private.yufa_budget_transition_label(old.state, new.state);
      if v_budget_alert_label is not null then
        v_activity_label := v_budget_alert_label;
      end if;
    end if;
  end if;

  insert into public.yufa_activity_push_events(user_id, source_device_id, revision, activity_label)
  values (new.user_id, v_device_id, new.revision, v_activity_label)
  on conflict (user_id, revision) do nothing;

  return new;
end;
$function$;
revoke all on function private.yufa_enqueue_activity_push_event() from public, anon, authenticated;

        then (tx.value ->> 'adminFee')::numeric
      else 0 end), 0)
    into v_new_daily_spent
    from pg_catalog.jsonb_array_elements(
      case when pg_catalog.jsonb_typeof(p_new -> 'transactions') = 'array'
        then p_new -> 'transactions' else '[]'::jsonb end
    ) tx(value)
    where private.yufa_try_date(tx.value ->> 'date') = v_today
      and nullif(tx.value ->> 'walletId', '') is not null
      and coalesce(pg_catalog.lower(tx.value ->> 'status'), '') not in ('void', 'cancelled', 'canceled', 'deleted', 'rejected', 'pending')
      and tx.value ->> 'deleted' is distinct from 'true'
      and tx.value ->> 'voided' is distinct from 'true'
      and tx.value ->> 'isDeleted' is distinct from 'true'
      and (tx.value ->> 'type' <> 'transfer'
        or (nullif(tx.value ->> 'toWalletId', '') is not null
          and tx.value ->> 'toWalletId' <> tx.value ->> 'walletId'));

    select coalesce(sum(case
      when tx.value ->> 'type' = 'expense' and tx.value ->> 'amount' ~ '^[0-9]+([.][0-9]+)?(jsonb, jsonb) from public, anon, authenticated;

create or replace function private.yufa_enqueue_activity_push_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_device_id text;
  v_activity_label text := 'Aktivitas umum YUFA Finance diperbarui';
  v_new_items jsonb := '[]'::jsonb;
  v_old_items jsonb := '[]'::jsonb;
  v_new_count integer := 0;
  v_old_count integer := 0;
  v_new_transaction jsonb;
  v_changed_record jsonb;
  v_budget_alert_label text;
begin
  if auth.uid() is null or auth.uid() <> new.user_id then
    return new;
  end if;

  if tg_op = 'UPDATE' and
     new.state is not distinct from old.state and
     new.reports is not distinct from old.reports and
     new.onboarding_complete is not distinct from old.onboarding_complete then
    return new;
  end if;

  if (new.state #> '{settings,notificationsEnabled}') = 'false'::jsonb then
    return new;
  end if;

  v_device_id := private.yufa_current_device_id();
  if v_device_id is null or new.revision is null or new.revision < 1 then
    return new;
  end if;

  if tg_op = 'INSERT' then
    v_activity_label := 'Data awal akun berhasil disimpan';
  else
    v_new_items := case
      when pg_catalog.jsonb_typeof(new.state -> 'transactions') = 'array'
        then new.state -> 'transactions'
      else '[]'::jsonb
    end;
    v_old_items := case
      when pg_catalog.jsonb_typeof(old.state -> 'transactions') = 'array'
        then old.state -> 'transactions'
      else '[]'::jsonb
    end;

    if new.state -> 'transactions' is distinct from old.state -> 'transactions' then
      v_new_count := pg_catalog.jsonb_array_length(v_new_items);
      v_old_count := pg_catalog.jsonb_array_length(v_old_items);

      if v_new_count > v_old_count then
        select item.value into v_new_transaction
        from pg_catalog.jsonb_array_elements(v_new_items) with ordinality as item(value, ordinality)
        where not exists (
          select 1
          from pg_catalog.jsonb_array_elements(v_old_items) as previous(value)
          where previous.value ->> 'id' = item.value ->> 'id'
        )
        order by item.ordinality desc
        limit 1;

        v_activity_label := case v_new_transaction ->> 'type'
          when 'income' then 'Pemasukan baru berhasil dicatat'
          when 'expense' then 'Pengeluaran baru berhasil dicatat'
          when 'transfer' then 'Transfer antar-dompet berhasil dicatat'
          else 'Transaksi baru berhasil dicatat'
        end;
        if nullif(pg_catalog.btrim(v_new_transaction ->> 'category'), '') is not null then
          v_activity_label := v_activity_label || ' · ' ||
            pg_catalog.left(pg_catalog.regexp_replace(v_new_transaction ->> 'category', '[[:cntrl:]]', '', 'g'), 40);
        end if;
      elsif v_new_count < v_old_count then
        v_activity_label := 'Transaksi berhasil dihapus';
      else
        select item.value into v_changed_record
        from pg_catalog.jsonb_array_elements(v_new_items) item(value)
        join pg_catalog.jsonb_array_elements(v_old_items) previous(value)
          on previous.value ->> 'id' = item.value ->> 'id'
        where item.value is distinct from previous.value
        limit 1;
        v_activity_label := case v_changed_record ->> 'type'
          when 'income' then 'Pemasukan diperbarui'
          when 'expense' then 'Pengeluaran diperbarui'
          when 'transfer' then 'Transfer diperbarui'
          else 'Transaksi diperbarui'
        end;
        if nullif(pg_catalog.btrim(v_changed_record ->> 'category'), '') is not null then
          v_activity_label := v_activity_label || ' · ' ||
            pg_catalog.left(pg_catalog.regexp_replace(v_changed_record ->> 'category', '[[:cntrl:]]', '', 'g'), 40);
        end if;
      end if;
    elsif new.state -> 'calendarAgendas' is distinct from old.state -> 'calendarAgendas' then
      v_new_count := case
        when pg_catalog.jsonb_typeof(new.state -> 'calendarAgendas') = 'array'
          then pg_catalog.jsonb_array_length(new.state -> 'calendarAgendas')
        else 0
      end;
      v_old_count := case
        when pg_catalog.jsonb_typeof(old.state -> 'calendarAgendas') = 'array'
          then pg_catalog.jsonb_array_length(old.state -> 'calendarAgendas')
        else 0
      end;
      v_activity_label := case
        when v_new_count > v_old_count then 'Agenda berhasil ditambahkan'
        when v_new_count < v_old_count then 'Agenda berhasil dihapus'
        else 'Agenda berhasil diperbarui'
      end;
    elsif new.state -> 'wallets' is distinct from old.state -> 'wallets' then
      v_activity_label := 'Data dompet berhasil diperbarui';
    elsif new.state -> 'debts' is distinct from old.state -> 'debts' then
      select item.value into v_changed_record
      from pg_catalog.jsonb_array_elements(
        case when pg_catalog.jsonb_typeof(new.state -> 'debts') = 'array'
          then new.state -> 'debts' else '[]'::jsonb end
      ) item(value)
      where not exists (
        select 1 from pg_catalog.jsonb_array_elements(
          case when pg_catalog.jsonb_typeof(old.state -> 'debts') = 'array'
            then old.state -> 'debts' else '[]'::jsonb end
        ) previous(value)
        where previous.value ->> 'id' = item.value ->> 'id'
          and previous.value is not distinct from item.value
      )
      limit 1;
      v_activity_label := case v_changed_record ->> 'kind'
        when 'receivable' then 'Data piutang diperbarui'
        else 'Data utang diperbarui'
      end;
      if nullif(pg_catalog.btrim(v_changed_record ->> 'counterparty'), '') is not null then
        v_activity_label := v_activity_label || ' · ' ||
          pg_catalog.left(pg_catalog.regexp_replace(v_changed_record ->> 'counterparty', '[[:cntrl:]]', '', 'g'), 40);
      end if;
    elsif new.state -> 'budgets' is distinct from old.state -> 'budgets' then
      v_activity_label := 'Anggaran berhasil diperbarui';
    elsif new.state -> 'bills' is distinct from old.state -> 'bills' then
      select item.value into v_changed_record
      from pg_catalog.jsonb_array_elements(
        case when pg_catalog.jsonb_typeof(new.state -> 'bills') = 'array'
          then new.state -> 'bills' else '[]'::jsonb end
      ) item(value)
      where not exists (
        select 1 from pg_catalog.jsonb_array_elements(
          case when pg_catalog.jsonb_typeof(old.state -> 'bills') = 'array'
            then old.state -> 'bills' else '[]'::jsonb end
        ) previous(value)
        where previous.value ->> 'id' = item.value ->> 'id'
          and previous.value is not distinct from item.value
      )
      limit 1;
      v_activity_label := 'Tagihan rutin diperbarui';
      if nullif(pg_catalog.btrim(v_changed_record ->> 'title'), '') is not null then
        v_activity_label := v_activity_label || ' · ' ||
          pg_catalog.left(pg_catalog.regexp_replace(v_changed_record ->> 'title', '[[:cntrl:]]', '', 'g'), 40);
      end if;
    elsif new.state -> 'dreams' is distinct from old.state -> 'dreams' then
      v_activity_label := 'Target impian berhasil diperbarui';
    elsif new.state -> 'customCategories' is distinct from old.state -> 'customCategories' then
      v_activity_label := 'Kategori transaksi berhasil diperbarui';
    elsif new.state -> 'investmentQuotes' is distinct from old.state -> 'investmentQuotes' then
      v_activity_label := 'Data referensi investasi berhasil diperbarui';
    elsif new.state -> 'profile' is distinct from old.state -> 'profile' then
      v_activity_label := 'Profil akun berhasil diperbarui';
    elsif new.state -> 'settings' is distinct from old.state -> 'settings' then
      v_activity_label := 'Pengaturan akun berhasil diperbarui';
    elsif new.state -> 'ui' is distinct from old.state -> 'ui' then
      v_activity_label := 'Preferensi tampilan berhasil diperbarui';
    elsif new.state -> 'meta' is distinct from old.state -> 'meta' then
      v_activity_label := 'Data aplikasi berhasil disinkronkan';
    elsif new.state -> 'license' is distinct from old.state -> 'license' then
      v_activity_label := 'Status lisensi aplikasi diperbarui';
    elsif new.reports is distinct from old.reports then
      v_activity_label := 'Laporan keuangan berhasil diperbarui';
    elsif new.onboarding_complete is distinct from old.onboarding_complete then
      v_activity_label := 'Pengaturan awal akun berhasil diperbarui';
    end if;
    if new.state -> 'transactions' is distinct from old.state -> 'transactions'
       or new.state -> 'budgets' is distinct from old.state -> 'budgets' then
      v_budget_alert_label := private.yufa_budget_transition_label(old.state, new.state);
      if v_budget_alert_label is not null then
        v_activity_label := v_budget_alert_label;
      end if;
    end if;
  end if;

  insert into public.yufa_activity_push_events(user_id, source_device_id, revision, activity_label)
  values (new.user_id, v_device_id, new.revision, v_activity_label)
  on conflict (user_id, revision) do nothing;

  return new;
end;
$function$;
revoke all on function private.yufa_enqueue_activity_push_event() from public, anon, authenticated;

        then (tx.value ->> 'amount')::numeric
      when tx.value ->> 'type' = 'transfer' and tx.value ->> 'adminFee' ~ '^[0-9]+([.][0-9]+)?(jsonb, jsonb) from public, anon, authenticated;

create or replace function private.yufa_enqueue_activity_push_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_device_id text;
  v_activity_label text := 'Aktivitas umum YUFA Finance diperbarui';
  v_new_items jsonb := '[]'::jsonb;
  v_old_items jsonb := '[]'::jsonb;
  v_new_count integer := 0;
  v_old_count integer := 0;
  v_new_transaction jsonb;
  v_changed_record jsonb;
  v_budget_alert_label text;
begin
  if auth.uid() is null or auth.uid() <> new.user_id then
    return new;
  end if;

  if tg_op = 'UPDATE' and
     new.state is not distinct from old.state and
     new.reports is not distinct from old.reports and
     new.onboarding_complete is not distinct from old.onboarding_complete then
    return new;
  end if;

  if (new.state #> '{settings,notificationsEnabled}') = 'false'::jsonb then
    return new;
  end if;

  v_device_id := private.yufa_current_device_id();
  if v_device_id is null or new.revision is null or new.revision < 1 then
    return new;
  end if;

  if tg_op = 'INSERT' then
    v_activity_label := 'Data awal akun berhasil disimpan';
  else
    v_new_items := case
      when pg_catalog.jsonb_typeof(new.state -> 'transactions') = 'array'
        then new.state -> 'transactions'
      else '[]'::jsonb
    end;
    v_old_items := case
      when pg_catalog.jsonb_typeof(old.state -> 'transactions') = 'array'
        then old.state -> 'transactions'
      else '[]'::jsonb
    end;

    if new.state -> 'transactions' is distinct from old.state -> 'transactions' then
      v_new_count := pg_catalog.jsonb_array_length(v_new_items);
      v_old_count := pg_catalog.jsonb_array_length(v_old_items);

      if v_new_count > v_old_count then
        select item.value into v_new_transaction
        from pg_catalog.jsonb_array_elements(v_new_items) with ordinality as item(value, ordinality)
        where not exists (
          select 1
          from pg_catalog.jsonb_array_elements(v_old_items) as previous(value)
          where previous.value ->> 'id' = item.value ->> 'id'
        )
        order by item.ordinality desc
        limit 1;

        v_activity_label := case v_new_transaction ->> 'type'
          when 'income' then 'Pemasukan baru berhasil dicatat'
          when 'expense' then 'Pengeluaran baru berhasil dicatat'
          when 'transfer' then 'Transfer antar-dompet berhasil dicatat'
          else 'Transaksi baru berhasil dicatat'
        end;
        if nullif(pg_catalog.btrim(v_new_transaction ->> 'category'), '') is not null then
          v_activity_label := v_activity_label || ' · ' ||
            pg_catalog.left(pg_catalog.regexp_replace(v_new_transaction ->> 'category', '[[:cntrl:]]', '', 'g'), 40);
        end if;
      elsif v_new_count < v_old_count then
        v_activity_label := 'Transaksi berhasil dihapus';
      else
        select item.value into v_changed_record
        from pg_catalog.jsonb_array_elements(v_new_items) item(value)
        join pg_catalog.jsonb_array_elements(v_old_items) previous(value)
          on previous.value ->> 'id' = item.value ->> 'id'
        where item.value is distinct from previous.value
        limit 1;
        v_activity_label := case v_changed_record ->> 'type'
          when 'income' then 'Pemasukan diperbarui'
          when 'expense' then 'Pengeluaran diperbarui'
          when 'transfer' then 'Transfer diperbarui'
          else 'Transaksi diperbarui'
        end;
        if nullif(pg_catalog.btrim(v_changed_record ->> 'category'), '') is not null then
          v_activity_label := v_activity_label || ' · ' ||
            pg_catalog.left(pg_catalog.regexp_replace(v_changed_record ->> 'category', '[[:cntrl:]]', '', 'g'), 40);
        end if;
      end if;
    elsif new.state -> 'calendarAgendas' is distinct from old.state -> 'calendarAgendas' then
      v_new_count := case
        when pg_catalog.jsonb_typeof(new.state -> 'calendarAgendas') = 'array'
          then pg_catalog.jsonb_array_length(new.state -> 'calendarAgendas')
        else 0
      end;
      v_old_count := case
        when pg_catalog.jsonb_typeof(old.state -> 'calendarAgendas') = 'array'
          then pg_catalog.jsonb_array_length(old.state -> 'calendarAgendas')
        else 0
      end;
      v_activity_label := case
        when v_new_count > v_old_count then 'Agenda berhasil ditambahkan'
        when v_new_count < v_old_count then 'Agenda berhasil dihapus'
        else 'Agenda berhasil diperbarui'
      end;
    elsif new.state -> 'wallets' is distinct from old.state -> 'wallets' then
      v_activity_label := 'Data dompet berhasil diperbarui';
    elsif new.state -> 'debts' is distinct from old.state -> 'debts' then
      select item.value into v_changed_record
      from pg_catalog.jsonb_array_elements(
        case when pg_catalog.jsonb_typeof(new.state -> 'debts') = 'array'
          then new.state -> 'debts' else '[]'::jsonb end
      ) item(value)
      where not exists (
        select 1 from pg_catalog.jsonb_array_elements(
          case when pg_catalog.jsonb_typeof(old.state -> 'debts') = 'array'
            then old.state -> 'debts' else '[]'::jsonb end
        ) previous(value)
        where previous.value ->> 'id' = item.value ->> 'id'
          and previous.value is not distinct from item.value
      )
      limit 1;
      v_activity_label := case v_changed_record ->> 'kind'
        when 'receivable' then 'Data piutang diperbarui'
        else 'Data utang diperbarui'
      end;
      if nullif(pg_catalog.btrim(v_changed_record ->> 'counterparty'), '') is not null then
        v_activity_label := v_activity_label || ' · ' ||
          pg_catalog.left(pg_catalog.regexp_replace(v_changed_record ->> 'counterparty', '[[:cntrl:]]', '', 'g'), 40);
      end if;
    elsif new.state -> 'budgets' is distinct from old.state -> 'budgets' then
      v_activity_label := 'Anggaran berhasil diperbarui';
    elsif new.state -> 'bills' is distinct from old.state -> 'bills' then
      select item.value into v_changed_record
      from pg_catalog.jsonb_array_elements(
        case when pg_catalog.jsonb_typeof(new.state -> 'bills') = 'array'
          then new.state -> 'bills' else '[]'::jsonb end
      ) item(value)
      where not exists (
        select 1 from pg_catalog.jsonb_array_elements(
          case when pg_catalog.jsonb_typeof(old.state -> 'bills') = 'array'
            then old.state -> 'bills' else '[]'::jsonb end
        ) previous(value)
        where previous.value ->> 'id' = item.value ->> 'id'
          and previous.value is not distinct from item.value
      )
      limit 1;
      v_activity_label := 'Tagihan rutin diperbarui';
      if nullif(pg_catalog.btrim(v_changed_record ->> 'title'), '') is not null then
        v_activity_label := v_activity_label || ' · ' ||
          pg_catalog.left(pg_catalog.regexp_replace(v_changed_record ->> 'title', '[[:cntrl:]]', '', 'g'), 40);
      end if;
    elsif new.state -> 'dreams' is distinct from old.state -> 'dreams' then
      v_activity_label := 'Target impian berhasil diperbarui';
    elsif new.state -> 'customCategories' is distinct from old.state -> 'customCategories' then
      v_activity_label := 'Kategori transaksi berhasil diperbarui';
    elsif new.state -> 'investmentQuotes' is distinct from old.state -> 'investmentQuotes' then
      v_activity_label := 'Data referensi investasi berhasil diperbarui';
    elsif new.state -> 'profile' is distinct from old.state -> 'profile' then
      v_activity_label := 'Profil akun berhasil diperbarui';
    elsif new.state -> 'settings' is distinct from old.state -> 'settings' then
      v_activity_label := 'Pengaturan akun berhasil diperbarui';
    elsif new.state -> 'ui' is distinct from old.state -> 'ui' then
      v_activity_label := 'Preferensi tampilan berhasil diperbarui';
    elsif new.state -> 'meta' is distinct from old.state -> 'meta' then
      v_activity_label := 'Data aplikasi berhasil disinkronkan';
    elsif new.state -> 'license' is distinct from old.state -> 'license' then
      v_activity_label := 'Status lisensi aplikasi diperbarui';
    elsif new.reports is distinct from old.reports then
      v_activity_label := 'Laporan keuangan berhasil diperbarui';
    elsif new.onboarding_complete is distinct from old.onboarding_complete then
      v_activity_label := 'Pengaturan awal akun berhasil diperbarui';
    end if;
    if new.state -> 'transactions' is distinct from old.state -> 'transactions'
       or new.state -> 'budgets' is distinct from old.state -> 'budgets' then
      v_budget_alert_label := private.yufa_budget_transition_label(old.state, new.state);
      if v_budget_alert_label is not null then
        v_activity_label := v_budget_alert_label;
      end if;
    end if;
  end if;

  insert into public.yufa_activity_push_events(user_id, source_device_id, revision, activity_label)
  values (new.user_id, v_device_id, new.revision, v_activity_label)
  on conflict (user_id, revision) do nothing;

  return new;
end;
$function$;
revoke all on function private.yufa_enqueue_activity_push_event() from public, anon, authenticated;

        then (tx.value ->> 'adminFee')::numeric
      else 0 end), 0)
    into v_old_daily_spent
    from pg_catalog.jsonb_array_elements(
      case when pg_catalog.jsonb_typeof(p_old -> 'transactions') = 'array'
        then p_old -> 'transactions' else '[]'::jsonb end
    ) tx(value)
    where private.yufa_try_date(tx.value ->> 'date') = v_today
      and nullif(tx.value ->> 'walletId', '') is not null
      and coalesce(pg_catalog.lower(tx.value ->> 'status'), '') not in ('void', 'cancelled', 'canceled', 'deleted', 'rejected', 'pending')
      and tx.value ->> 'deleted' is distinct from 'true'
      and tx.value ->> 'voided' is distinct from 'true'
      and tx.value ->> 'isDeleted' is distinct from 'true'
      and (tx.value ->> 'type' <> 'transfer'
        or (nullif(tx.value ->> 'toWalletId', '') is not null
          and tx.value ->> 'toWalletId' <> tx.value ->> 'walletId'));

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

create or replace function private.yufa_enqueue_activity_push_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_device_id text;
  v_activity_label text := 'Aktivitas umum YUFA Finance diperbarui';
  v_new_items jsonb := '[]'::jsonb;
  v_old_items jsonb := '[]'::jsonb;
  v_new_count integer := 0;
  v_old_count integer := 0;
  v_new_transaction jsonb;
  v_changed_record jsonb;
  v_budget_alert_label text;
begin
  if auth.uid() is null or auth.uid() <> new.user_id then
    return new;
  end if;

  if tg_op = 'UPDATE' and
     new.state is not distinct from old.state and
     new.reports is not distinct from old.reports and
     new.onboarding_complete is not distinct from old.onboarding_complete then
    return new;
  end if;

  if (new.state #> '{settings,notificationsEnabled}') = 'false'::jsonb then
    return new;
  end if;

  v_device_id := private.yufa_current_device_id();
  if v_device_id is null or new.revision is null or new.revision < 1 then
    return new;
  end if;

  if tg_op = 'INSERT' then
    v_activity_label := 'Data awal akun berhasil disimpan';
  else
    v_new_items := case
      when pg_catalog.jsonb_typeof(new.state -> 'transactions') = 'array'
        then new.state -> 'transactions'
      else '[]'::jsonb
    end;
    v_old_items := case
      when pg_catalog.jsonb_typeof(old.state -> 'transactions') = 'array'
        then old.state -> 'transactions'
      else '[]'::jsonb
    end;

    if new.state -> 'transactions' is distinct from old.state -> 'transactions' then
      v_new_count := pg_catalog.jsonb_array_length(v_new_items);
      v_old_count := pg_catalog.jsonb_array_length(v_old_items);

      if v_new_count > v_old_count then
        select item.value into v_new_transaction
        from pg_catalog.jsonb_array_elements(v_new_items) with ordinality as item(value, ordinality)
        where not exists (
          select 1
          from pg_catalog.jsonb_array_elements(v_old_items) as previous(value)
          where previous.value ->> 'id' = item.value ->> 'id'
        )
        order by item.ordinality desc
        limit 1;

        v_activity_label := case v_new_transaction ->> 'type'
          when 'income' then 'Pemasukan baru berhasil dicatat'
          when 'expense' then 'Pengeluaran baru berhasil dicatat'
          when 'transfer' then 'Transfer antar-dompet berhasil dicatat'
          else 'Transaksi baru berhasil dicatat'
        end;
        if nullif(pg_catalog.btrim(v_new_transaction ->> 'category'), '') is not null then
          v_activity_label := v_activity_label || ' · ' ||
            pg_catalog.left(pg_catalog.regexp_replace(v_new_transaction ->> 'category', '[[:cntrl:]]', '', 'g'), 40);
        end if;
      elsif v_new_count < v_old_count then
        v_activity_label := 'Transaksi berhasil dihapus';
      else
        select item.value into v_changed_record
        from pg_catalog.jsonb_array_elements(v_new_items) item(value)
        join pg_catalog.jsonb_array_elements(v_old_items) previous(value)
          on previous.value ->> 'id' = item.value ->> 'id'
        where item.value is distinct from previous.value
        limit 1;
        v_activity_label := case v_changed_record ->> 'type'
          when 'income' then 'Pemasukan diperbarui'
          when 'expense' then 'Pengeluaran diperbarui'
          when 'transfer' then 'Transfer diperbarui'
          else 'Transaksi diperbarui'
        end;
        if nullif(pg_catalog.btrim(v_changed_record ->> 'category'), '') is not null then
          v_activity_label := v_activity_label || ' · ' ||
            pg_catalog.left(pg_catalog.regexp_replace(v_changed_record ->> 'category', '[[:cntrl:]]', '', 'g'), 40);
        end if;
      end if;
    elsif new.state -> 'calendarAgendas' is distinct from old.state -> 'calendarAgendas' then
      v_new_count := case
        when pg_catalog.jsonb_typeof(new.state -> 'calendarAgendas') = 'array'
          then pg_catalog.jsonb_array_length(new.state -> 'calendarAgendas')
        else 0
      end;
      v_old_count := case
        when pg_catalog.jsonb_typeof(old.state -> 'calendarAgendas') = 'array'
          then pg_catalog.jsonb_array_length(old.state -> 'calendarAgendas')
        else 0
      end;
      v_activity_label := case
        when v_new_count > v_old_count then 'Agenda berhasil ditambahkan'
        when v_new_count < v_old_count then 'Agenda berhasil dihapus'
        else 'Agenda berhasil diperbarui'
      end;
    elsif new.state -> 'wallets' is distinct from old.state -> 'wallets' then
      v_activity_label := 'Data dompet berhasil diperbarui';
    elsif new.state -> 'debts' is distinct from old.state -> 'debts' then
      select item.value into v_changed_record
      from pg_catalog.jsonb_array_elements(
        case when pg_catalog.jsonb_typeof(new.state -> 'debts') = 'array'
          then new.state -> 'debts' else '[]'::jsonb end
      ) item(value)
      where not exists (
        select 1 from pg_catalog.jsonb_array_elements(
          case when pg_catalog.jsonb_typeof(old.state -> 'debts') = 'array'
            then old.state -> 'debts' else '[]'::jsonb end
        ) previous(value)
        where previous.value ->> 'id' = item.value ->> 'id'
          and previous.value is not distinct from item.value
      )
      limit 1;
      v_activity_label := case v_changed_record ->> 'kind'
        when 'receivable' then 'Data piutang diperbarui'
        else 'Data utang diperbarui'
      end;
      if nullif(pg_catalog.btrim(v_changed_record ->> 'counterparty'), '') is not null then
        v_activity_label := v_activity_label || ' · ' ||
          pg_catalog.left(pg_catalog.regexp_replace(v_changed_record ->> 'counterparty', '[[:cntrl:]]', '', 'g'), 40);
      end if;
    elsif new.state -> 'budgets' is distinct from old.state -> 'budgets' then
      v_activity_label := 'Anggaran berhasil diperbarui';
    elsif new.state -> 'bills' is distinct from old.state -> 'bills' then
      select item.value into v_changed_record
      from pg_catalog.jsonb_array_elements(
        case when pg_catalog.jsonb_typeof(new.state -> 'bills') = 'array'
          then new.state -> 'bills' else '[]'::jsonb end
      ) item(value)
      where not exists (
        select 1 from pg_catalog.jsonb_array_elements(
          case when pg_catalog.jsonb_typeof(old.state -> 'bills') = 'array'
            then old.state -> 'bills' else '[]'::jsonb end
        ) previous(value)
        where previous.value ->> 'id' = item.value ->> 'id'
          and previous.value is not distinct from item.value
      )
      limit 1;
      v_activity_label := 'Tagihan rutin diperbarui';
      if nullif(pg_catalog.btrim(v_changed_record ->> 'title'), '') is not null then
        v_activity_label := v_activity_label || ' · ' ||
          pg_catalog.left(pg_catalog.regexp_replace(v_changed_record ->> 'title', '[[:cntrl:]]', '', 'g'), 40);
      end if;
    elsif new.state -> 'dreams' is distinct from old.state -> 'dreams' then
      v_activity_label := 'Target impian berhasil diperbarui';
    elsif new.state -> 'customCategories' is distinct from old.state -> 'customCategories' then
      v_activity_label := 'Kategori transaksi berhasil diperbarui';
    elsif new.state -> 'investmentQuotes' is distinct from old.state -> 'investmentQuotes' then
      v_activity_label := 'Data referensi investasi berhasil diperbarui';
    elsif new.state -> 'profile' is distinct from old.state -> 'profile' then
      v_activity_label := 'Profil akun berhasil diperbarui';
    elsif new.state -> 'settings' is distinct from old.state -> 'settings' then
      v_activity_label := 'Pengaturan akun berhasil diperbarui';
    elsif new.state -> 'ui' is distinct from old.state -> 'ui' then
      v_activity_label := 'Preferensi tampilan berhasil diperbarui';
    elsif new.state -> 'meta' is distinct from old.state -> 'meta' then
      v_activity_label := 'Data aplikasi berhasil disinkronkan';
    elsif new.state -> 'license' is distinct from old.state -> 'license' then
      v_activity_label := 'Status lisensi aplikasi diperbarui';
    elsif new.reports is distinct from old.reports then
      v_activity_label := 'Laporan keuangan berhasil diperbarui';
    elsif new.onboarding_complete is distinct from old.onboarding_complete then
      v_activity_label := 'Pengaturan awal akun berhasil diperbarui';
    end if;
    if new.state -> 'transactions' is distinct from old.state -> 'transactions'
       or new.state -> 'budgets' is distinct from old.state -> 'budgets' then
      v_budget_alert_label := private.yufa_budget_transition_label(old.state, new.state);
      if v_budget_alert_label is not null then
        v_activity_label := v_budget_alert_label;
      end if;
    end if;
  end if;

  insert into public.yufa_activity_push_events(user_id, source_device_id, revision, activity_label)
  values (new.user_id, v_device_id, new.revision, v_activity_label)
  on conflict (user_id, revision) do nothing;

  return new;
end;
$function$;
revoke all on function private.yufa_enqueue_activity_push_event() from public, anon, authenticated;

-- Keep pending cross-device activity events recoverable for the full queue
-- retention window. Sent/expired endpoints are excluded before fan-out.
create or replace function public.yufa_get_activity_push_candidates_v2()
returns table (
  event_id uuid,
  user_id uuid,
  revision bigint,
  activity_label text,
  subscription_id uuid,
  device_id text,
  endpoint text,
  endpoint_hash text,
  p256dh text,
  auth_secret text
)
language sql
stable
security definer
set search_path = ''
as $function$
  select
    e.id,
    e.user_id,
    e.revision,
    e.activity_label,
    s.id,
    s.device_id,
    s.endpoint,
    s.endpoint_hash,
    s.p256dh,
    s.auth_secret
  from public.yufa_activity_push_events e
  join public.yufa_push_subscriptions s
    on s.user_id = e.user_id
   and s.device_id <> e.source_device_id
   and s.is_active = true
   and s.created_at <= e.created_at
  join public.yufa_account_devices d
    on d.user_id = s.user_id
   and d.device_id = s.device_id
   and d.status = 'active'
  join public.yufa_device_sessions ds
    on ds.user_id = s.user_id
   and ds.device_id = s.device_id
   and ds.status = 'active'
  join auth.sessions auth_session
    on auth_session.id = ds.session_id
   and auth_session.user_id = ds.user_id
   and (auth_session.not_after is null or auth_session.not_after > pg_catalog.now())
  join public.yufa_user_data account_data
    on account_data.user_id = e.user_id
  where e.created_at >= pg_catalog.now() - interval '7 days'
    and s.endpoint_hash ~ '^[a-f0-9]{64}$'
    and (account_data.state #> '{settings,notificationsEnabled}') is distinct from 'false'::jsonb
    and not exists (
      select 1
      from public.yufa_activity_push_delivery_ledger delivered
      where delivered.event_id = e.id
        and delivered.endpoint_hash = s.endpoint_hash
        and delivered.status in ('sent', 'expired')
    )
  order by e.created_at asc, e.revision asc;
$function$;

revoke all on function public.yufa_get_activity_push_candidates_v2() from public, anon, authenticated;
grant execute on function public.yufa_get_activity_push_candidates_v2() to service_role;
