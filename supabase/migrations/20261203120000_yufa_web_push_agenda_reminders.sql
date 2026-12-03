-- Extend the existing production Web Push persistence schema additively.
-- Production already has yufa_push_subscriptions and yufa_push_delivery_ledger
-- from 20261203101055_agenda_web_push_persistence. Never create parallel tables.

alter table public.yufa_push_subscriptions
  add column if not exists device_id text,
  add column if not exists is_active boolean not null default true,
  add column if not exists revoked_at timestamptz;

do $block$
begin
  if not exists (
    select 1 from pg_catalog.pg_constraint
    where conrelid = 'public.yufa_push_subscriptions'::regclass
      and conname = 'yufa_push_subscriptions_device_fk'
  ) then
    alter table public.yufa_push_subscriptions
      add constraint yufa_push_subscriptions_device_fk
      foreign key (user_id, device_id)
      references public.yufa_account_devices(user_id, device_id)
      on delete cascade;
  end if;
end;
$block$;

create index if not exists yufa_push_subscriptions_user_device_active_idx
  on public.yufa_push_subscriptions(user_id, device_id)
  where is_active = true;

-- Keep one idempotency record per reminder and per device endpoint.
-- Existing legacy ledger rows are retained with a neutral endpoint hash.
alter table public.yufa_push_delivery_ledger
  add column if not exists endpoint_hash text;

update public.yufa_push_delivery_ledger
set endpoint_hash = pg_catalog.repeat('0', 64)
where endpoint_hash is null;

alter table public.yufa_push_delivery_ledger
  alter column endpoint_hash set not null;

do $block$
begin
  if not exists (
    select 1 from pg_catalog.pg_constraint
    where conrelid = 'public.yufa_push_delivery_ledger'::regclass
      and conname = 'yufa_push_delivery_ledger_endpoint_hash_check'
  ) then
    alter table public.yufa_push_delivery_ledger
      add constraint yufa_push_delivery_ledger_endpoint_hash_check
      check (endpoint_hash ~ '^[a-f0-9]{64}$');
  end if;
end;
$block$;

alter table public.yufa_push_delivery_ledger
  drop constraint if exists yufa_push_delivery_ledger_idempotency_key;

create unique index if not exists yufa_push_delivery_ledger_idempotency_key
  on public.yufa_push_delivery_ledger(user_id, agenda_id, reminder_kind, scheduled_for, endpoint_hash);

create index if not exists yufa_push_delivery_ledger_due_idx
  on public.yufa_push_delivery_ledger(status, scheduled_for);

alter table public.yufa_push_subscriptions enable row level security;
alter table public.yufa_push_delivery_ledger enable row level security;

revoke all on public.yufa_push_subscriptions from anon;
revoke all on public.yufa_push_delivery_ledger from public, anon, authenticated;
grant select, insert, update, delete on public.yufa_push_subscriptions to authenticated, service_role;
grant select, insert, update, delete on public.yufa_push_delivery_ledger to service_role;

-- Expose only the minimum agenda fields required by the trusted dispatcher.
-- The Edge Function must never receive the user's complete financial state.
create or replace function public.yufa_get_agenda_push_candidates()
returns table (
  user_id uuid,
  agenda jsonb,
  notifications_enabled boolean
)
language sql
stable
security definer
set search_path = ''
as $function$
  select
    d.user_id,
    pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
      'id', a.value ->> 'id',
      'title', a.value ->> 'title',
      'date', a.value ->> 'date',
      'time', a.value ->> 'time',
      'timeZone', coalesce(a.value ->> 'timeZone', 'Asia/Jakarta'),
      'isCancelled', a.value -> 'isCancelled',
      'cancelled', a.value -> 'cancelled',
      'status', a.value ->> 'status'
    )) as agenda,
    coalesce(d.state #> '{settings,notificationsEnabled}' <> 'false'::jsonb, true)
      as notifications_enabled
  from public.yufa_user_data d
  cross join lateral pg_catalog.jsonb_array_elements(
    case
      when pg_catalog.jsonb_typeof(d.state -> 'calendarAgendas') = 'array'
        then d.state -> 'calendarAgendas'
      else '[]'::jsonb
    end
  ) as a(value)
  where pg_catalog.jsonb_typeof(d.state) = 'object';
$function$;

revoke all on function public.yufa_get_agenda_push_candidates() from public, anon, authenticated;
grant execute on function public.yufa_get_agenda_push_candidates() to service_role;
