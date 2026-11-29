-- Secure, owner-only account overview for YUFA Admin Center.
-- The only initial administrator is the confirmed account explicitly authorized below.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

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
  if v_admin_id is null or v_admin_id <> '051f713f-feed-4ec7-904c-b0d76bc5fcaf'::uuid
     or not exists (
       select 1
       from auth.users u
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
      select pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'id', u.id,
          'email', u.email,
          'created_at', u.created_at,
          'email_confirmed_at', u.email_confirmed_at,
          'last_sign_in_at', u.last_sign_in_at,
          'has_cloud_data', exists (
            select 1 from public.yufa_user_data d where d.user_id = u.id
          )
        )
        order by u.created_at asc
      )
      from auth.users u
    ), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$function$;

revoke all on function private.yufa_admin_overview() from public, anon, authenticated;
grant execute on function private.yufa_admin_overview() to authenticated;

create or replace function public.yufa_admin_overview()
returns jsonb
language sql
security invoker
set search_path = ''
as $function$
  select private.yufa_admin_overview();
$function$;

revoke all on function public.yufa_admin_overview() from public, anon;
grant execute on function public.yufa_admin_overview() to authenticated;
