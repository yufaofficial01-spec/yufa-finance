-- Financial due-date reminders for recurring bills, payables and receivables.
-- Additive only: does not mutate financial state or existing delivery history.

create table if not exists public.yufa_financial_push_delivery_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  reminder_id text not null,
  reminder_kind text not null check (reminder_kind in ('ONE_DAY_BEFORE', 'DUE_TODAY', 'OVERDUE_DAILY')),
  scheduled_for timestamptz not null,
  endpoint_hash text not null check (endpoint_hash ~ '^[a-f0-9]{64}$'),
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed', 'expired')),
  attempt_count integer not null default 0 check (attempt_count >= 0),
  sent_at timestamptz,
  last_error_code text,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  constraint yufa_financial_push_delivery_idempotency_key
    unique (user_id, reminder_id, reminder_kind, scheduled_for, endpoint_hash)
);

create index if not exists yufa_financial_push_delivery_status_idx
  on public.yufa_financial_push_delivery_ledger(status, scheduled_for);

alter table public.yufa_financial_push_delivery_ledger enable row level security;
revoke all on public.yufa_financial_push_delivery_ledger from public, anon, authenticated;
grant all on public.yufa_financial_push_delivery_ledger to service_role;

create or replace function private.yufa_try_date(p_value text)
returns date
language plpgsql
immutable
set search_path = ''
as $function$
begin
  if p_value is null or p_value !~ '^\\d{4}-\\d{2}-\\d{2}
-- Dates are evaluated in Asia/Jakarta. One-day-before and due-date reminders
-- are scheduled at local 00:00; overdue items get one daily catch-up reminder.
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
    select d.user_id, d.state,
      (pg_catalog.now() at time zone 'Asia/Jakarta')::date as local_today
    from public.yufa_user_data d
    where pg_catalog.jsonb_typeof(d.state) = 'object'
      and (d.state #> '{settings,notificationsEnabled}') is distinct from 'false'::jsonb
  ),
  bill_rows as (
    select
      a.user_id,
      'bill:' || coalesce(b.value ->> 'id', '') as reminder_id,
      pg_catalog.btrim(coalesce(b.value ->> 'title', 'Tagihan rutin')) as title,
      case when b.value ->> 'nextDueDate' ~ '^\d{4}-\d{2}-\d{2}$'
        then (b.value ->> 'nextDueDate')::date end as due_date,
      a.local_today,
      a.state,
      b.value as bill
    from account_state a
    cross join lateral pg_catalog.jsonb_array_elements(
      case when pg_catalog.jsonb_typeof(a.state -> 'bills') = 'array'
        then a.state -> 'bills' else '[]'::jsonb end
    ) b(value)
    where nullif(b.value ->> 'id', '') is not null
      and b.value ->> 'title' is not null
      and b.value ->> 'isActive' = 'true'
      and (case when b.value ->> 'endDate' ~ '^\d{4}-\d{2}-\d{2}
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
          and h.value ->> 'transactionId' is not null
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
          )
      )
  ),
  debt_rows as (
    select
      a.user_id,
      'debt:' || coalesce(r.value ->> 'id', '') as reminder_id,
      case when r.value ->> 'kind' = 'receivable'
        then 'Piutang dari ' || coalesce(nullif(pg_catalog.btrim(r.value ->> 'counterparty'), ''), 'kontak')
        else 'Utang kepada ' || coalesce(nullif(pg_catalog.btrim(r.value ->> 'counterparty'), ''), 'kontak')
      end as title,
      case when r.value ->> 'dueDate' ~ '^\d{4}-\d{2}-\d{2}$'
        then (r.value ->> 'dueDate')::date end as due_date,
      a.local_today,
      case when coalesce(r.value ->> 'amount', '') ~ '^\d+(\.\d+)?$'
        then (r.value ->> 'amount')::numeric else 0 end as amount,
      coalesce((
        select sum(case when p.value ->> 'amount' ~ '^\d+(\.\d+)?$'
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
      ((due_date - 1)::timestamp at time zone 'Asia/Jakarta') as scheduled_for,
      title, title || ' jatuh tempo besok.' as body
    from unpaid_bills
    where due_date > local_today
    union all
    select user_id, reminder_id, 'DUE_TODAY',
      (due_date::timestamp at time zone 'Asia/Jakarta'),
      title, title || ' jatuh tempo hari ini.' 
    from unpaid_bills
    where due_date = local_today
    union all
    select user_id, reminder_id, 'OVERDUE_DAILY',
      (local_today::timestamp at time zone 'Asia/Jakarta'),
      title, title || ' masih belum diselesaikan dan sudah melewati jatuh tempo.'
    from unpaid_bills
    where due_date < local_today
    union all
    select user_id, reminder_id, 'ONE_DAY_BEFORE',
      ((due_date - 1)::timestamp at time zone 'Asia/Jakarta'),
      title, title || ' jatuh tempo besok.'
    from debt_rows
    where due_date > local_today + 1 and amount > paid
    union all
    select user_id, reminder_id, 'DUE_TODAY',
      (due_date::timestamp at time zone 'Asia/Jakarta'),
      title, title || ' jatuh tempo hari ini.'
    from debt_rows
    where due_date = local_today and amount > paid
    union all
    select user_id, reminder_id, 'OVERDUE_DAILY',
      (local_today::timestamp at time zone 'Asia/Jakarta'),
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

        then (b.value ->> 'endDate')::date >= a.local_today else true end)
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
          and h.value ->> 'transactionId' is not null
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
          )
      )
  ),
  debt_rows as (
    select
      a.user_id,
      'debt:' || coalesce(r.value ->> 'id', '') as reminder_id,
      case when r.value ->> 'kind' = 'receivable'
        then 'Piutang dari ' || coalesce(nullif(pg_catalog.btrim(r.value ->> 'counterparty'), ''), 'kontak')
        else 'Utang kepada ' || coalesce(nullif(pg_catalog.btrim(r.value ->> 'counterparty'), ''), 'kontak')
      end as title,
      case when r.value ->> 'dueDate' ~ '^\d{4}-\d{2}-\d{2}$'
        then (r.value ->> 'dueDate')::date end as due_date,
      a.local_today,
      case when coalesce(r.value ->> 'amount', '') ~ '^\d+(\.\d+)?$'
        then (r.value ->> 'amount')::numeric else 0 end as amount,
      coalesce((
        select sum(case when p.value ->> 'amount' ~ '^\d+(\.\d+)?$'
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
    where r.value ->> 'id' is not null
      and r.value ->> 'kind' in ('payable', 'receivable')
  ),
  reminders as (
    select user_id, reminder_id, 'ONE_DAY_BEFORE'::text as reminder_kind,
      ((due_date - 1)::timestamp at time zone 'Asia/Jakarta') as scheduled_for,
      title, title || ' jatuh tempo besok.' as body
    from unpaid_bills
    where due_date > local_today
    union all
    select user_id, reminder_id, 'DUE_TODAY',
      (due_date::timestamp at time zone 'Asia/Jakarta'),
      title, title || ' jatuh tempo hari ini.' 
    from unpaid_bills
    where due_date = local_today
    union all
    select user_id, reminder_id, 'OVERDUE_DAILY',
      (local_today::timestamp at time zone 'Asia/Jakarta'),
      title, title || ' masih belum diselesaikan dan sudah melewati jatuh tempo.'
    from unpaid_bills
    where due_date < local_today
    union all
    select user_id, reminder_id, 'ONE_DAY_BEFORE',
      ((due_date - 1)::timestamp at time zone 'Asia/Jakarta'),
      title, title || ' jatuh tempo besok.'
    from debt_rows
    where due_date > local_today + 1 and amount > paid
    union all
    select user_id, reminder_id, 'DUE_TODAY',
      (due_date::timestamp at time zone 'Asia/Jakarta'),
      title, title || ' jatuh tempo hari ini.'
    from debt_rows
    where due_date = local_today and amount > paid
    union all
    select user_id, reminder_id, 'OVERDUE_DAILY',
      (local_today::timestamp at time zone 'Asia/Jakarta'),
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
 then return null; end if;
  return p_value::date;
exception when others then
  return null;
end;
$function$;

revoke all on function private.yufa_try_date(text) from public, anon, authenticated;

-- Return only the minimum fields required for a due-date push.
-- Dates are evaluated in Asia/Jakarta. One-day-before and due-date reminders
-- are scheduled at local 00:00; overdue items get one daily catch-up reminder.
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
    select d.user_id, d.state,
      (pg_catalog.now() at time zone 'Asia/Jakarta')::date as local_today
    from public.yufa_user_data d
    where pg_catalog.jsonb_typeof(d.state) = 'object'
      and (d.state #> '{settings,notificationsEnabled}') is distinct from 'false'::jsonb
  ),
  bill_rows as (
    select
      a.user_id,
      'bill:' || coalesce(b.value ->> 'id', '') as reminder_id,
      pg_catalog.btrim(coalesce(b.value ->> 'title', 'Tagihan rutin')) as title,
      case when b.value ->> 'nextDueDate' ~ '^\d{4}-\d{2}-\d{2}$'
        then (b.value ->> 'nextDueDate')::date end as due_date,
      a.local_today,
      a.state,
      b.value as bill
    from account_state a
    cross join lateral pg_catalog.jsonb_array_elements(
      case when pg_catalog.jsonb_typeof(a.state -> 'bills') = 'array'
        then a.state -> 'bills' else '[]'::jsonb end
    ) b(value)
    where nullif(b.value ->> 'id', '') is not null
      and b.value ->> 'title' is not null
      and b.value ->> 'isActive' = 'true'
      and (case when b.value ->> 'endDate' ~ '^\d{4}-\d{2}-\d{2}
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
          and h.value ->> 'transactionId' is not null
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
          )
      )
  ),
  debt_rows as (
    select
      a.user_id,
      'debt:' || coalesce(r.value ->> 'id', '') as reminder_id,
      case when r.value ->> 'kind' = 'receivable'
        then 'Piutang dari ' || coalesce(nullif(pg_catalog.btrim(r.value ->> 'counterparty'), ''), 'kontak')
        else 'Utang kepada ' || coalesce(nullif(pg_catalog.btrim(r.value ->> 'counterparty'), ''), 'kontak')
      end as title,
      case when r.value ->> 'dueDate' ~ '^\d{4}-\d{2}-\d{2}$'
        then (r.value ->> 'dueDate')::date end as due_date,
      a.local_today,
      case when coalesce(r.value ->> 'amount', '') ~ '^\d+(\.\d+)?$'
        then (r.value ->> 'amount')::numeric else 0 end as amount,
      coalesce((
        select sum(case when p.value ->> 'amount' ~ '^\d+(\.\d+)?$'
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
      ((due_date - 1)::timestamp at time zone 'Asia/Jakarta') as scheduled_for,
      title, title || ' jatuh tempo besok.' as body
    from unpaid_bills
    where due_date > local_today
    union all
    select user_id, reminder_id, 'DUE_TODAY',
      (due_date::timestamp at time zone 'Asia/Jakarta'),
      title, title || ' jatuh tempo hari ini.' 
    from unpaid_bills
    where due_date = local_today
    union all
    select user_id, reminder_id, 'OVERDUE_DAILY',
      (local_today::timestamp at time zone 'Asia/Jakarta'),
      title, title || ' masih belum diselesaikan dan sudah melewati jatuh tempo.'
    from unpaid_bills
    where due_date < local_today
    union all
    select user_id, reminder_id, 'ONE_DAY_BEFORE',
      ((due_date - 1)::timestamp at time zone 'Asia/Jakarta'),
      title, title || ' jatuh tempo besok.'
    from debt_rows
    where due_date > local_today + 1 and amount > paid
    union all
    select user_id, reminder_id, 'DUE_TODAY',
      (due_date::timestamp at time zone 'Asia/Jakarta'),
      title, title || ' jatuh tempo hari ini.'
    from debt_rows
    where due_date = local_today and amount > paid
    union all
    select user_id, reminder_id, 'OVERDUE_DAILY',
      (local_today::timestamp at time zone 'Asia/Jakarta'),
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

        then (b.value ->> 'endDate')::date >= a.local_today else true end)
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
          and h.value ->> 'transactionId' is not null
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
          )
      )
  ),
  debt_rows as (
    select
      a.user_id,
      'debt:' || coalesce(r.value ->> 'id', '') as reminder_id,
      case when r.value ->> 'kind' = 'receivable'
        then 'Piutang dari ' || coalesce(nullif(pg_catalog.btrim(r.value ->> 'counterparty'), ''), 'kontak')
        else 'Utang kepada ' || coalesce(nullif(pg_catalog.btrim(r.value ->> 'counterparty'), ''), 'kontak')
      end as title,
      case when r.value ->> 'dueDate' ~ '^\d{4}-\d{2}-\d{2}$'
        then (r.value ->> 'dueDate')::date end as due_date,
      a.local_today,
      case when coalesce(r.value ->> 'amount', '') ~ '^\d+(\.\d+)?$'
        then (r.value ->> 'amount')::numeric else 0 end as amount,
      coalesce((
        select sum(case when p.value ->> 'amount' ~ '^\d+(\.\d+)?$'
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
    where r.value ->> 'id' is not null
      and r.value ->> 'kind' in ('payable', 'receivable')
  ),
  reminders as (
    select user_id, reminder_id, 'ONE_DAY_BEFORE'::text as reminder_kind,
      ((due_date - 1)::timestamp at time zone 'Asia/Jakarta') as scheduled_for,
      title, title || ' jatuh tempo besok.' as body
    from unpaid_bills
    where due_date > local_today
    union all
    select user_id, reminder_id, 'DUE_TODAY',
      (due_date::timestamp at time zone 'Asia/Jakarta'),
      title, title || ' jatuh tempo hari ini.' 
    from unpaid_bills
    where due_date = local_today
    union all
    select user_id, reminder_id, 'OVERDUE_DAILY',
      (local_today::timestamp at time zone 'Asia/Jakarta'),
      title, title || ' masih belum diselesaikan dan sudah melewati jatuh tempo.'
    from unpaid_bills
    where due_date < local_today
    union all
    select user_id, reminder_id, 'ONE_DAY_BEFORE',
      ((due_date - 1)::timestamp at time zone 'Asia/Jakarta'),
      title, title || ' jatuh tempo besok.'
    from debt_rows
    where due_date > local_today + 1 and amount > paid
    union all
    select user_id, reminder_id, 'DUE_TODAY',
      (due_date::timestamp at time zone 'Asia/Jakarta'),
      title, title || ' jatuh tempo hari ini.'
    from debt_rows
    where due_date = local_today and amount > paid
    union all
    select user_id, reminder_id, 'OVERDUE_DAILY',
      (local_today::timestamp at time zone 'Asia/Jakarta'),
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
