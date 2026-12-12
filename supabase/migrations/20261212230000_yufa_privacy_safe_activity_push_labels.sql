-- Keep lock-screen activity notifications privacy-safe.
-- Only fixed labels are persisted. Never append user-controlled category, title,
-- wallet, counterparty, merchant, amount, or free-form note values.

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
  v_new_type text;
  v_new_debt_kind text;
  v_budget_alert_label text;
begin
  if auth.uid() is null or auth.uid() <> new.user_id then
    return new;
  end if;

  if tg_op = 'UPDATE'
     and new.state is not distinct from old.state
     and new.reports is not distinct from old.reports
     and new.onboarding_complete is not distinct from old.onboarding_complete then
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
        select item.value ->> 'type'
          into v_new_type
          from pg_catalog.jsonb_array_elements(v_new_items)
            with ordinality as item(value, ordinality)
         where not exists (
           select 1
             from pg_catalog.jsonb_array_elements(v_old_items) as previous(value)
            where previous.value ->> 'id' = item.value ->> 'id'
         )
         order by item.ordinality desc
         limit 1;

        v_activity_label := case v_new_type
          when 'income' then 'Pemasukan baru berhasil dicatat'
          when 'expense' then 'Pengeluaran baru berhasil dicatat'
          when 'transfer' then 'Transfer antar-dompet berhasil dicatat'
          else 'Transaksi baru berhasil dicatat'
        end;
      elsif v_new_count < v_old_count then
        v_activity_label := 'Transaksi berhasil dihapus';
      else
        v_activity_label := 'Detail transaksi berhasil diperbarui';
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
      v_new_items := case
        when pg_catalog.jsonb_typeof(new.state -> 'debts') = 'array'
          then new.state -> 'debts'
        else '[]'::jsonb
      end;
      v_old_items := case
        when pg_catalog.jsonb_typeof(old.state -> 'debts') = 'array'
          then old.state -> 'debts'
        else '[]'::jsonb
      end;
      v_new_count := pg_catalog.jsonb_array_length(v_new_items);
      v_old_count := pg_catalog.jsonb_array_length(v_old_items);

      if v_new_count > v_old_count then
        select item.value ->> 'kind'
          into v_new_debt_kind
          from pg_catalog.jsonb_array_elements(v_new_items) as item(value)
         where not exists (
           select 1 from pg_catalog.jsonb_array_elements(v_old_items) as previous(value)
            where previous.value ->> 'id' = item.value ->> 'id'
         )
         limit 1;
        v_activity_label := case
          when v_new_debt_kind = 'receivable' then 'Piutang baru ditambahkan'
          else 'Utang baru ditambahkan'
        end;
      elsif v_new_count < v_old_count then
        v_activity_label := 'Data utang diperbarui';
      else
        v_activity_label := 'Data utang diperbarui';
      end if;

    elsif new.state -> 'budgets' is distinct from old.state -> 'budgets' then
      v_activity_label := 'Anggaran diperbarui';
      v_budget_alert_label := private.yufa_budget_transition_label(old.state, new.state);
      if v_budget_alert_label in (
        'Anggaran harian terlampaui',
        'Pengeluaran hari ini mendekati batas anggaran harian'
      ) then
        v_activity_label := v_budget_alert_label;
      end if;

    elsif new.state -> 'bills' is distinct from old.state -> 'bills' then
      v_new_count := case
        when pg_catalog.jsonb_typeof(new.state -> 'bills') = 'array'
          then pg_catalog.jsonb_array_length(new.state -> 'bills')
        else 0
      end;
      v_old_count := case
        when pg_catalog.jsonb_typeof(old.state -> 'bills') = 'array'
          then pg_catalog.jsonb_array_length(old.state -> 'bills')
        else 0
      end;
      v_activity_label := case
        when v_new_count > v_old_count then 'Tagihan rutin baru ditambahkan'
        else 'Tagihan rutin diperbarui'
      end;

    elsif new.state -> 'dreams' is distinct from old.state -> 'dreams' then
      v_activity_label := 'Target impian diperbarui';
    elsif new.state -> 'customCategories' is distinct from old.state -> 'customCategories' then
      v_activity_label := 'Kategori transaksi diperbarui';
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
  end if;

  insert into public.yufa_activity_push_events(
    user_id, source_device_id, revision, activity_label
  )
  values (
    new.user_id, v_device_id, new.revision, v_activity_label
  )
  on conflict (user_id, revision) do nothing;

  return new;
end;
$function$;

revoke all on function private.yufa_enqueue_activity_push_event()
  from public, anon, authenticated;
