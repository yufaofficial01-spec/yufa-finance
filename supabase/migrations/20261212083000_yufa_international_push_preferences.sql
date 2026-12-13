-- Global timezone-aware due reminders and minimal notification language lookup.
-- Additive and backward-compatible: no user financial state or delivery ledger is changed.

create or replace function public.yufa_get_financial_reminder_candidates()
returns table (
  user_id uuid,
  reminder_id text,
  reminder_kind text,
  scheduled_for timestamptz,
  title text,
  body text
)
language sql
stable
security definer
set search_path = ''
as $function$
  with account_state as (
    select
      d.user_id,
      d.state,
      zone.local_time_zone,
      (pg_catalog.now() at time zone zone.local_time_zone)::date as local_today
    from public.yufa_user_data d
    cross join lateral (
      select coalesce((
        select z.name
        from pg_catalog.pg_timezone_names z
        where z.name = nullif(pg_catalog.btrim(
          d.state #>> '{settings,internationalization,timezone}'
        ), '')
        limit 1
      ), 'Asia/Jakarta') as local_time_zone
    ) zone
    where pg_catalog.jsonb_typeof(d.state) = 'object'
      and (d.state #> '{settings,notificationsEnabled}') is distinct from 'false'::jsonb
  ),
  bill_rows as (
    select
      a.user_id,
      'bill:' || (b.value ->> 'id') as reminder_id,
      pg_catalog.left(pg_catalog.regexp_replace(
        pg_catalog.btrim(coalesce(b.value ->> 'title', 'Tagihan rutin')),
        '[[:cntrl:]]', '', 'g'), 80) as title,
      private.yufa_try_date(b.value ->> 'nextDueDate') as due_date,
      a.local_today,
      a.local_time_zone,
      a.state,
      b.value as bill
    from account_state a
    cross join lateral pg_catalog.jsonb_array_elements(
      case when pg_catalog.jsonb_typeof(a.state -> 'bills') = 'array'
        then a.state -> 'bills' else '[]'::jsonb end
    ) b(value)
    where nullif(b.value ->> 'id', '') is not null
      and nullif(pg_catalog.btrim(b.value ->> 'title'), '') is not null
      and b.value ->> 'isActive' = 'true'
      and (
        private.yufa_try_date(b.value ->> 'endDate') is null
        or private.yufa_try_date(b.value ->> 'endDate') >= a.local_today
      )
  ),
  unpaid_bills as (
    select b.* from bill_rows b
    where b.due_date is not null
      and not exists (
        select 1
        from pg_catalog.jsonb_array_elements(
          case when pg_catalog.jsonb_typeof(b.bill -> 'paymentHistory') = 'array'
            then b.bill -> 'paymentHistory' else '[]'::jsonb end
        ) h(value)
        where h.value ->> 'dueDate' = b.due_date::text
          and nullif(h.value ->> 'transactionId', '') is not null
          and exists (
            select 1
            from pg_catalog.jsonb_array_elements(
              case when pg_catalog.jsonb_typeof(b.state -> 'transactions') = 'array'
                then b.state -> 'transactions' else '[]'::jsonb end
            ) tx(value)
            where tx.value ->> 'id' = h.value ->> 'transactionId'
              and tx.value ->> 'billId' = b.bill ->> 'id'
              and tx.value ->> 'billDueDate' = b.due_date::text
              and tx.value ->> 'type' = 'expense'
              and coalesce(pg_catalog.lower(tx.value ->> 'status'), 'completed')
                not in ('pending','cancelled','canceled','void','voided','deleted','rejected')
              and tx.value ->> 'deleted' is distinct from 'true'
              and tx.value ->> 'isDeleted' is distinct from 'true'
              and tx.value ->> 'voided' is distinct from 'true'
              and tx.value ->> 'isCancelled' is distinct from 'true'
              and tx.value ->> 'cancelled' is distinct from 'true'
          )
      )
  ),
  debt_rows as (
    select
      a.user_id,
      'debt:' || (r.value ->> 'id') as reminder_id,
      case when r.value ->> 'kind' = 'receivable'
        then 'Piutang dari ' || pg_catalog.left(pg_catalog.regexp_replace(
          coalesce(nullif(pg_catalog.btrim(r.value ->> 'counterparty'), ''), 'kontak'),
          '[[:cntrl:]]', '', 'g'), 60)
        else 'Utang kepada ' || pg_catalog.left(pg_catalog.regexp_replace(
          coalesce(nullif(pg_catalog.btrim(r.value ->> 'counterparty'), ''), 'kontak'),
          '[[:cntrl:]]', '', 'g'), 60)
      end as title,
      private.yufa_try_date(r.value ->> 'dueDate') as due_date,
      a.local_today,
      a.local_time_zone,
      case when coalesce(r.value ->> 'amount', '') ~ '^[0-9]+([.][0-9]+)?$'
        then (r.value ->> 'amount')::numeric else 0 end as amount,
      coalesce((
        select sum(case when p.value ->> 'amount' ~ '^[0-9]+([.][0-9]+)?$'
          then (p.value ->> 'amount')::numeric else 0 end)
        from pg_catalog.jsonb_array_elements(
          case when pg_catalog.jsonb_typeof(r.value -> 'payments') = 'array'
            then r.value -> 'payments' else '[]'::jsonb end
        ) p(value)
      ), 0) as paid
    from account_state a
    cross join lateral pg_catalog.jsonb_array_elements(
      case when pg_catalog.jsonb_typeof(a.state -> 'debts') = 'array'
        then a.state -> 'debts' else '[]'::jsonb end
    ) r(value)
    where nullif(r.value ->> 'id', '') is not null
      and r.value ->> 'kind' in ('payable', 'receivable')
  ),
  reminders as (
    select user_id, reminder_id, 'ONE_DAY_BEFORE'::text as reminder_kind,
      ((due_date - 1)::timestamp at time zone local_time_zone) as scheduled_for,
      title, title || ' jatuh tempo besok.' as body
    from unpaid_bills
    where due_date > local_today
    union all
    select user_id, reminder_id, 'DUE_TODAY',
      (due_date::timestamp at time zone local_time_zone),
      title, title || ' jatuh tempo hari ini.'
    from unpaid_bills
    where due_date = local_today
    union all
    select user_id, reminder_id, 'OVERDUE_DAILY',
      (local_today::timestamp at time zone local_time_zone),
      title, title || ' masih belum diselesaikan dan sudah melewati jatuh tempo.'
    from unpaid_bills
    where due_date < local_today
    union all
    select user_id, reminder_id, 'ONE_DAY_BEFORE',
      ((due_date - 1)::timestamp at time zone local_time_zone),
      title, title || ' jatuh tempo besok.'
    from debt_rows
    where due_date > local_today and amount > paid
    union all
    select user_id, reminder_id, 'DUE_TODAY',
      (due_date::timestamp at time zone local_time_zone),
      title, title || ' jatuh tempo hari ini.'
    from debt_rows
    where due_date = local_today and amount > paid
    union all
    select user_id, reminder_id, 'OVERDUE_DAILY',
      (local_today::timestamp at time zone local_time_zone),
      title, title || ' masih memiliki sisa dan sudah melewati jatuh tempo.'
    from debt_rows
    where due_date < local_today and amount > paid
  )
  select r.user_id, r.reminder_id, r.reminder_kind, r.scheduled_for, r.title, r.body
  from reminders r
  where r.reminder_id not like '%:'
  order by r.scheduled_for asc, r.reminder_id asc;
$function$;

revoke all on function public.yufa_get_financial_reminder_candidates() from public, anon, authenticated;
grant execute on function public.yufa_get_financial_reminder_candidates() to service_role;

-- The Edge Function needs only the locale preference, not the user's financial state.
create or replace function public.yufa_get_push_notification_languages(p_user_ids uuid[])
returns table (
  user_id uuid,
  language text
)
language sql
stable
security definer
set search_path = ''
as $function$
  select
    d.user_id,
    case lower(coalesce(d.state #>> '{settings,internationalization,language}', 'id'))
      when 'en' then 'en'
      when 'ar' then 'ar'
      else 'id'
    end as language
  from public.yufa_user_data d
  where pg_catalog.jsonb_typeof(d.state) = 'object'
    and d.user_id = any(coalesce(p_user_ids, array[]::uuid[]));
$function$;

revoke all on function public.yufa_get_push_notification_languages(uuid[]) from public, anon, authenticated;
grant execute on function public.yufa_get_push_notification_languages(uuid[]) to service_role;
