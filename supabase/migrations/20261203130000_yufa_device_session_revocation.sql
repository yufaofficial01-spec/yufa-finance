-- Enforce per-device session revocation at the database authorization boundary.
-- Additive only: financial records and existing auth users are not modified or deleted.
alter table public.yufa_account_devices
  add column if not exists status text not null default 'active'
    check (status in ('active','revoked')),
  add column if not exists revoked_at timestamptz,
  add column if not exists revoked_by uuid references auth.users(id) on delete set null;

create table if not exists public.yufa_device_sessions (
  session_id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  device_id text not null,
  status text not null default 'active' check (status in ('active','revoked')),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  revoked_at timestamptz,
  revoked_by uuid references auth.users(id) on delete set null,
  constraint yufa_device_sessions_device_fk
    foreign key (user_id, device_id)
    references public.yufa_account_devices(user_id, device_id)
    on delete cascade
);

create index if not exists yufa_device_sessions_user_device_idx
  on public.yufa_device_sessions(user_id, device_id, status);

alter table public.yufa_device_sessions enable row level security;
revoke all on public.yufa_device_sessions from anon, authenticated;
grant all on public.yufa_device_sessions to service_role;

-- Preserve sessions that predate this migration while the new client enrolls them.
-- New Auth sessions must be explicitly registered to a device before accessing cloud data.
create table if not exists private.yufa_device_session_policy (
  singleton boolean primary key default true check (singleton),
  legacy_session_cutoff timestamptz not null default pg_catalog.now()
);
insert into private.yufa_device_session_policy(singleton)
values (true)
on conflict (singleton) do nothing;
revoke all on private.yufa_device_session_policy from public, anon, authenticated;

-- A session is trusted when it is active in the device registry, or is a
-- pre-migration legacy session not yet enrolled. Explicitly revoked sessions
-- never receive the legacy fallback.
create or replace function private.yufa_current_device_session_active()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select
    (select auth.uid()) is not null
    and nullif((select auth.jwt() ->> 'session_id'), '') is not null
    and exists (
      select 1
      from auth.sessions s
      where s.id = nullif((select auth.jwt() ->> 'session_id'), '')::uuid
        and s.user_id = (select auth.uid())
        and (s.not_after is null or s.not_after > pg_catalog.now())
        and not exists (
          select 1
          from public.yufa_device_sessions revoked
          where revoked.session_id = s.id
            and revoked.status = 'revoked'
        )
        and (
          exists (
            select 1
            from public.yufa_device_sessions ds
            join public.yufa_account_devices d
              on d.user_id = ds.user_id
             and d.device_id = ds.device_id
            where ds.session_id = s.id
              and ds.user_id = s.user_id
              and ds.status = 'active'
              and d.status = 'active'
          )
          or s.created_at < (
            select policy.legacy_session_cutoff
            from private.yufa_device_session_policy policy
            where policy.singleton = true
          )
        )
    );
$function$;

revoke all on function private.yufa_current_device_session_active() from public, anon;
grant execute on function private.yufa_current_device_session_active() to authenticated;

-- Resolve the device bound to the caller's current Auth session without
-- granting authenticated users direct access to the private session registry.
create or replace function private.yufa_current_device_id()
returns text
language sql
stable
security definer
set search_path = ''
as $function$
  select ds.device_id
  from public.yufa_device_sessions ds
  join public.yufa_account_devices d
    on d.user_id = ds.user_id
   and d.device_id = ds.device_id
  where ds.session_id = nullif((select auth.jwt() ->> 'session_id'), '')::uuid
    and ds.user_id = (select auth.uid())
    and ds.status = 'active'
    and d.status = 'active'
  limit 1;
$function$;

revoke all on function private.yufa_current_device_id() from public, anon;
grant execute on function private.yufa_current_device_id() to authenticated;

-- Registration is the only path that creates a device/session binding.
-- A previously revoked session_id can never be reactivated.
create or replace function public.yufa_register_device_session(
  p_device_id text,
  p_device_name text,
  p_device_type text,
  p_browser text,
  p_operating_system text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_session_id uuid;
  v_session_text text := auth.jwt() ->> 'session_id';
  v_device public.yufa_account_devices%rowtype;
begin
  if v_user_id is null or v_session_text is null or v_session_text !~* '^[0-9a-f-]{36}$' then
    raise exception 'AUTH_SESSION_REQUIRED' using errcode = '42501';
  end if;
  v_session_id := v_session_text::uuid;

  if not exists (
    select 1 from auth.sessions s
    where s.id = v_session_id and s.user_id = v_user_id
      and (s.not_after is null or s.not_after > pg_catalog.now())
  ) then
    raise exception 'AUTH_SESSION_REVOKED' using errcode = '42501';
  end if;

  if exists (
    select 1 from public.yufa_device_sessions ds
    where ds.session_id = v_session_id and ds.status = 'revoked'
  ) then
    raise exception 'DEVICE_SESSION_REVOKED' using errcode = '42501';
  end if;

  if p_device_id !~* '^[a-f0-9-]{32,36}$'
     or pg_catalog.char_length(p_device_name) not between 1 and 120
     or p_device_type not in ('Ponsel','Tablet','Desktop')
     or pg_catalog.char_length(p_browser) not between 1 and 80
     or pg_catalog.char_length(p_operating_system) not between 1 and 80 then
    raise exception 'INVALID_DEVICE_METADATA' using errcode = '22023';
  end if;

  insert into public.yufa_account_devices(
    user_id, device_id, device_name, device_type, browser, operating_system,
    first_seen_at, last_seen_at, status, revoked_at, revoked_by
  ) values (
    v_user_id, p_device_id, p_device_name, p_device_type, p_browser, p_operating_system,
    pg_catalog.now(), pg_catalog.now(), 'active', null, null
  )
  on conflict (user_id, device_id) do update set
    device_name = excluded.device_name,
    device_type = excluded.device_type,
    browser = excluded.browser,
    operating_system = excluded.operating_system,
    last_seen_at = pg_catalog.now(),
    status = 'active',
    revoked_at = null,
    revoked_by = null
  returning * into v_device;

  insert into public.yufa_device_sessions(
    session_id, user_id, device_id, status, created_at, last_seen_at
  ) values (
    v_session_id, v_user_id, p_device_id, 'active', pg_catalog.now(), pg_catalog.now()
  )
  on conflict (session_id) do update set
    last_seen_at = pg_catalog.now()
  where public.yufa_device_sessions.status = 'active';

  if not exists (
    select 1 from public.yufa_device_sessions ds
    where ds.session_id = v_session_id and ds.user_id = v_user_id
      and ds.device_id = p_device_id and ds.status = 'active'
  ) then
    raise exception 'DEVICE_SESSION_REVOKED' using errcode = '42501';
  end if;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'device_id', v_device.device_id,
    'status', v_device.status,
    'session_id', v_session_id
  );
end;
$function$;

-- Revocation updates durable device history, disables its push subscription,
-- and deletes matching Auth sessions so refresh tokens cannot renew them.
create or replace function public.yufa_revoke_device(p_device_id text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_revoked integer := 0;
begin
  if v_user_id is null or not private.yufa_current_device_session_active() then
    raise exception 'ACTIVE_DEVICE_SESSION_REQUIRED' using errcode = '42501';
  end if;
  if p_device_id is null or p_device_id !~* '^[a-f0-9-]{32,36}$' then
    raise exception 'INVALID_DEVICE_ID' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.yufa_account_devices d
    where d.user_id = v_user_id and d.device_id = p_device_id
  ) then
    raise exception 'DEVICE_NOT_FOUND' using errcode = 'P0002';
  end if;

  update public.yufa_device_sessions
  set status = 'revoked', revoked_at = pg_catalog.now(), revoked_by = v_user_id
  where user_id = v_user_id and device_id = p_device_id and status = 'active';
  get diagnostics v_revoked = row_count;

  update public.yufa_account_devices
  set status = 'revoked', revoked_at = pg_catalog.now(), revoked_by = v_user_id
  where user_id = v_user_id and device_id = p_device_id;

  update public.yufa_push_subscriptions
  set is_active = false, revoked_at = pg_catalog.now(), updated_at = pg_catalog.now()
  where user_id = v_user_id and device_id = p_device_id;

  delete from auth.sessions s
  using public.yufa_device_sessions ds
  where ds.session_id = s.id
    and ds.user_id = v_user_id
    and ds.device_id = p_device_id
    and ds.status = 'revoked';

  return pg_catalog.jsonb_build_object('ok', true, 'device_id', p_device_id, 'revoked_sessions', v_revoked);
end;
$function$;

revoke all on function public.yufa_register_device_session(text,text,text,text,text) from public, anon;
revoke all on function public.yufa_revoke_device(text) from public, anon;
grant execute on function public.yufa_register_device_session(text,text,text,text,text) to authenticated;
grant execute on function public.yufa_revoke_device(text) to authenticated;

-- A restrictive policy ANDs with existing ownership/role policies. It cannot
-- be bypassed by adding another permissive policy for the same table.
do $block$
declare
  t text;
begin
  foreach t in array array[
    'yufa_user_data',
    'yufa_account_devices',
    'yufa_family_data',
    'yufa_family_invitations',
    'yufa_family_members',
    'yufa_family_spaces',
    'yufa_push_subscriptions'
  ] loop
    execute pg_catalog.format(
      'drop policy if exists %I on public.%I',
      'Require active device session', t
    );
    execute pg_catalog.format(
      'create policy %I on public.%I as restrictive for all to authenticated using (private.yufa_current_device_session_active()) with check (private.yufa_current_device_session_active())',
      'Require active device session', t
    );
  end loop;
end;
$block$;

-- A subscription must belong to the exact device session making the request.
-- This prevents one active device from re-binding another device's push endpoint.
drop policy if exists "Require push subscription current device" on public.yufa_push_subscriptions;
create policy "Require push subscription current device"
  on public.yufa_push_subscriptions as restrictive for all to authenticated
  using (device_id = private.yufa_current_device_id())
  with check (device_id = private.yufa_current_device_id());

-- Device metadata is managed only by the guarded RPCs; clients may read history.
drop policy if exists "Users can register their own devices" on public.yufa_account_devices;
drop policy if exists "Users can update their own device history" on public.yufa_account_devices;
revoke insert, update, delete on public.yufa_account_devices from authenticated;
grant select on public.yufa_account_devices to authenticated;

-- Security-definer RPCs bypass RLS, so enforce the device-session check in their bodies too.
create or replace function public.yufa_save_my_data(p_state jsonb, p_expected_revision bigint)
returns bigint
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid;
  v_revision bigint;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if not private.yufa_current_device_session_active() then
    raise exception 'ACTIVE_DEVICE_SESSION_REQUIRED' using errcode = '42501';
  end if;
  if p_state is null or pg_catalog.jsonb_typeof(p_state) <> 'object' then
    raise exception 'Invalid YUFA state' using errcode = '22023';
  end if;
  if p_expected_revision is null or p_expected_revision < 0 then
    raise exception 'Invalid expected revision' using errcode = '22023';
  end if;

  if p_expected_revision = 0 then
    insert into public.yufa_user_data(user_id, state, revision, updated_at)
    values (v_user_id, p_state, 1, pg_catalog.now())
    on conflict (user_id) do nothing
    returning revision into v_revision;
  else
    update public.yufa_user_data as d
    set state = p_state, revision = d.revision + 1, updated_at = pg_catalog.now()
    where d.user_id = v_user_id and d.revision = p_expected_revision
    returning d.revision into v_revision;
  end if;

  if v_revision is null then
    raise exception 'YUFA_REVISION_CONFLICT' using errcode = '40001';
  end if;
  return v_revision;
end;
$function$;

create or replace function private.yufa_family_accept_invitation(p_token_hash text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_invite public.yufa_family_invitations%rowtype;
begin
  if auth.uid() is null or not private.yufa_current_device_session_active() then
    raise exception 'ACTIVE_DEVICE_SESSION_REQUIRED' using errcode='42501';
  end if;
  if p_token_hash !~ '^[a-f0-9]{64}$' then
    raise exception 'INVITE_INVALID' using errcode='22023';
  end if;
  select * into v_invite
  from public.yufa_family_invitations
  where token_hash = p_token_hash and accepted_at is null and expires_at > pg_catalog.now()
  for update;
  if not found then raise exception 'INVITE_INVALID_OR_EXPIRED' using errcode='22023'; end if;
  insert into public.yufa_family_members(family_id,user_id,role)
  values(v_invite.family_id,auth.uid(),v_invite.role)
  on conflict(family_id,user_id) do nothing;
  update public.yufa_family_invitations
  set accepted_by = auth.uid(), accepted_at = pg_catalog.now()
  where id = v_invite.id;
  return pg_catalog.jsonb_build_object('ok',true,'family_id',v_invite.family_id,'role',v_invite.role);
end;
$function$;

create or replace function private.yufa_admin_overview()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_admin_id uuid := auth.uid();
  v_result jsonb;
begin
  if v_admin_id is null
     or not private.yufa_current_device_session_active()
     or v_admin_id <> '051f713f-feed-4ec7-904c-b0d76bc5fcaf'::uuid
     or not exists (
       select 1 from auth.users u
       where u.id = v_admin_id
         and pg_catalog.lower(u.email) = 'yusrulfalahh@gmail.com'
         and u.email_confirmed_at is not null
     ) then
    raise exception 'Admin access denied' using errcode = '42501';
  end if;

  select pg_catalog.jsonb_build_object(
    'generated_at', pg_catalog.now(),
    'total_users', (select pg_catalog.count(*) from auth.users),
    'confirmed_users', (select pg_catalog.count(*) from auth.users where email_confirmed_at is not null),
    'users_with_cloud_data', (select pg_catalog.count(*) from public.yufa_user_data),
    'users', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'id', u.id, 'email', u.email, 'created_at', u.created_at,
        'email_confirmed_at', u.email_confirmed_at, 'last_sign_in_at', u.last_sign_in_at,
        'has_cloud_data', exists(select 1 from public.yufa_user_data d where d.user_id = u.id)
      ) order by u.created_at asc)
      from auth.users u
    ), '[]'::jsonb)
  ) into v_result;
  return v_result;
end;
$function$;

-- Public wrapper grants remain explicit; no secret/session metadata is exposed.
