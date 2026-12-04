-- Secure, generic cross-device activity push. No financial values or free-form notes
-- are copied into the notification queue or sent to lock-screen previews.

create table if not exists public.yufa_activity_push_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  source_device_id text not null,
  revision bigint not null check (revision > 0),
  created_at timestamptz not null default pg_catalog.now(),
  constraint yufa_activity_push_events_user_revision_key unique (user_id, revision)
);

create index if not exists yufa_activity_push_events_created_at_idx
  on public.yufa_activity_push_events(created_at);

alter table public.yufa_activity_push_events enable row level security;
revoke all on public.yufa_activity_push_events from public, anon, authenticated;
grant all on public.yufa_activity_push_events to service_role;

create table if not exists public.yufa_activity_push_delivery_ledger (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.yufa_activity_push_events(id) on delete cascade,
  endpoint_hash text not null check (endpoint_hash ~ '^[a-f0-9]{64}$'),
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed', 'expired')),
  attempt_count integer not null default 0 check (attempt_count >= 0),
  sent_at timestamptz,
  last_error_code text,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  constraint yufa_activity_push_delivery_idempotency_key unique (event_id, endpoint_hash)
);

create index if not exists yufa_activity_push_delivery_status_idx
  on public.yufa_activity_push_delivery_ledger(status, updated_at);

alter table public.yufa_activity_push_delivery_ledger enable row level security;
revoke all on public.yufa_activity_push_delivery_ledger from public, anon, authenticated;
grant all on public.yufa_activity_push_delivery_ledger to service_role;

-- Only a verified, currently registered source device can create an activity
-- event. The payload is intentionally limited to account + revision metadata.
create or replace function private.yufa_enqueue_activity_push_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_device_id text;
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

  insert into public.yufa_activity_push_events(user_id, source_device_id, revision)
  values (new.user_id, v_device_id, new.revision)
  on conflict (user_id, revision) do nothing;

  return new;
end;
$function$;

revoke all on function private.yufa_enqueue_activity_push_event() from public, anon, authenticated;

drop trigger if exists yufa_user_data_enqueue_activity_push on public.yufa_user_data;
create trigger yufa_user_data_enqueue_activity_push
after insert or update of state, reports, onboarding_complete
on public.yufa_user_data
for each row execute function private.yufa_enqueue_activity_push_event();

-- Service-role-only fan-out query. A destination must be a different device
-- with an active device record, an active registered session, and a valid
-- Supabase Auth session. Subscriptions created after an event never receive it.
create or replace function public.yufa_get_activity_push_candidates()
returns table (
  event_id uuid,
  user_id uuid,
  revision bigint,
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
  where e.created_at >= pg_catalog.now() - interval '10 minutes'
    and s.endpoint_hash ~ '^[a-f0-9]{64}$'
    and (account_data.state #> '{settings,notificationsEnabled}') is distinct from 'false'::jsonb
  order by e.created_at asc, e.revision asc;
$function$;

revoke all on function public.yufa_get_activity_push_candidates() from public, anon, authenticated;
grant execute on function public.yufa_get_activity_push_candidates() to service_role;

-- Explicit logout revokes only this Auth session and disables only this
-- device's push endpoint. Other signed-in devices remain untouched.
create or replace function public.yufa_unregister_current_device_session()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_session_id uuid;
  v_device_id text;
begin
  if v_user_id is null then
    raise exception 'AUTH_REQUIRED' using errcode = '42501';
  end if;

  v_session_id := nullif(auth.jwt() ->> 'session_id', '')::uuid;
  if v_session_id is null then
    return pg_catalog.jsonb_build_object('ok', true, 'unregistered', false);
  end if;

  select ds.device_id into v_device_id
  from public.yufa_device_sessions ds
  where ds.session_id = v_session_id
    and ds.user_id = v_user_id
    and ds.status = 'active'
  for update;

  if v_device_id is not null then
    update public.yufa_device_sessions
    set status = 'revoked', revoked_at = pg_catalog.now(), revoked_by = v_user_id
    where session_id = v_session_id and user_id = v_user_id and status = 'active';

    update public.yufa_push_subscriptions
    set is_active = false, revoked_at = pg_catalog.now(), updated_at = pg_catalog.now()
    where user_id = v_user_id and device_id = v_device_id;
  end if;

  return pg_catalog.jsonb_build_object('ok', true, 'unregistered', v_device_id is not null);
end;
$function$;

revoke all on function public.yufa_unregister_current_device_session() from public, anon;
grant execute on function public.yufa_unregister_current_device_session() to authenticated;
