-- Add owner-only live presence to YUFA Admin Center and a safe way to hide revoked devices.
-- Device history is retained; only the user's visible list is filtered.

alter table public.yufa_account_devices
  add column if not exists removed_from_list_at timestamptz;

create or replace function private.yufa_restore_device_list_visibility()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  -- A fresh authenticated login may reuse a device fingerprint, but never its
  -- revoked Auth session. Make the device visible again after new enrollment.
  if new.status = 'active' then
    new.removed_from_list_at := null;
  end if;
  return new;
end;
$function$;

revoke all on function private.yufa_restore_device_list_visibility() from public, anon, authenticated;

drop trigger if exists yufa_restore_device_list_visibility on public.yufa_account_devices;
create trigger yufa_restore_device_list_visibility
before insert or update of status on public.yufa_account_devices
for each row execute function private.yufa_restore_device_list_visibility();

create or replace function public.yufa_remove_revoked_device_from_list(p_device_id text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_updated integer := 0;
begin
  if v_user_id is null or not private.yufa_current_device_session_active() then
    raise exception 'ACTIVE_DEVICE_SESSION_REQUIRED' using errcode = '42501';
  end if;

  if p_device_id is null or p_device_id !~* '^[a-f0-9-]{32,36}$' then
    raise exception 'INVALID_DEVICE_ID' using errcode = '22023';
  end if;

  -- Hiding is deliberately allowed only after server-side session revocation.
  -- The underlying device/session audit records are retained.
  update public.yufa_account_devices
  set removed_from_list_at = pg_catalog.now()
  where user_id = v_user_id
    and device_id = p_device_id
    and status = 'revoked';

  get diagnostics v_updated = row_count;
  if v_updated = 0 then
    raise exception 'DEVICE_NOT_REVOKED_OR_NOT_FOUND' using errcode = 'P0001';
  end if;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'device_id', p_device_id,
    'removed_from_list', true,
    'security_history_retained', true
  );
end;
$function$;

revoke all on function public.yufa_remove_revoked_device_from_list(text) from public, anon;
grant execute on function public.yufa_remove_revoked_device_from_list(text) to authenticated;

-- The Admin Center RPC already has a server-side owner UUID + verified-email
-- gate. Presence metadata is returned only through that protected endpoint.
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
        'id', u.id,
        'email', u.email,
        'created_at', u.created_at,
        'email_confirmed_at', u.email_confirmed_at,
        'last_sign_in_at', u.last_sign_in_at,
        'has_cloud_data', exists (
          select 1 from public.yufa_user_data d where d.user_id = u.id
        ),
        'last_seen_at', (
          select max(d.last_seen_at)
          from public.yufa_account_devices d
          where d.user_id = u.id
        ),
        'is_online', exists (
          select 1
          from public.yufa_device_sessions ds
          join public.yufa_account_devices d
            on d.user_id = ds.user_id
           and d.device_id = ds.device_id
           and d.status = 'active'
          join auth.sessions auth_session
            on auth_session.id = ds.session_id
           and auth_session.user_id = ds.user_id
           and (auth_session.not_after is null or auth_session.not_after > pg_catalog.now())
          where ds.user_id = u.id
            and ds.status = 'active'
            and ds.last_seen_at >= pg_catalog.now() - interval '2 minutes'
            and d.last_seen_at >= pg_catalog.now() - interval '2 minutes'
        )
      ) order by u.created_at asc)
      from auth.users u
    ), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$function$;
