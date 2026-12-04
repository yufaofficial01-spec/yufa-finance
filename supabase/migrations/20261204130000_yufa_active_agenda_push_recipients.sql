-- Restrict agenda reminder recipients to currently enrolled, valid device sessions.
-- This closes the stale-subscription path without changing existing user or financial data.

create or replace function public.yufa_get_active_push_subscriptions()
returns table (
  id uuid,
  user_id uuid,
  endpoint text,
  endpoint_hash text,
  p256dh text,
  auth_secret text,
  device_id text
)
language sql
stable
security definer
set search_path = ''
as $function$
  select
    s.id,
    s.user_id,
    s.endpoint,
    s.endpoint_hash,
    s.p256dh,
    s.auth_secret,
    s.device_id
  from public.yufa_push_subscriptions s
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
  where s.is_active = true
    and s.device_id is not null
    and (s.expiration_time is null or s.expiration_time > pg_catalog.now())
    and s.endpoint_hash ~ '^[a-f0-9]{64}$'
  order by s.created_at asc;
$function$;

revoke all on function public.yufa_get_active_push_subscriptions() from public, anon, authenticated;
grant execute on function public.yufa_get_active_push_subscriptions() to service_role;
