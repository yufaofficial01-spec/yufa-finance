-- Persist a one-time empty-baseline entitlement across email confirmation.
-- New Auth users receive a pending entitlement at creation; it can only be consumed
-- after email verification, active device registration, and a strict empty-payload check.
-- Existing verified Auth users with no cloud snapshot receive the same one-time
-- empty-baseline entitlement so the current staging account can recover without recreation.

create table if not exists private.yufa_initial_baseline_bootstrap (
  user_id uuid primary key references auth.users(id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending', 'consumed')),
  created_at timestamptz not null default pg_catalog.now(),
  consumed_at timestamptz,
  constraint yufa_initial_baseline_consumed_at_check
    check ((status = 'pending' and consumed_at is null)
        or (status = 'consumed' and consumed_at is not null))
);

alter table private.yufa_initial_baseline_bootstrap enable row level security;
revoke all on table private.yufa_initial_baseline_bootstrap from public, anon, authenticated, service_role;

create or replace function private.yufa_seed_initial_baseline_bootstrap()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  insert into private.yufa_initial_baseline_bootstrap (user_id, status)
  values (new.id, 'pending')
  on conflict (user_id) do nothing;
  return new;
end;
$function$;

revoke all on function private.yufa_seed_initial_baseline_bootstrap() from public, anon, authenticated, service_role;

drop trigger if exists yufa_seed_initial_baseline_bootstrap on auth.users;
create trigger yufa_seed_initial_baseline_bootstrap
after insert on auth.users
for each row execute function private.yufa_seed_initial_baseline_bootstrap();

-- Backfill only users who have completed email verification and still have
-- no snapshot. This creates authorization metadata only; it does not insert
-- or modify any financial snapshot.
insert into private.yufa_initial_baseline_bootstrap (user_id, status)
select u.id, 'pending'
from auth.users as u
where u.email_confirmed_at is not null
  and not exists (
    select 1
    from public.yufa_user_data as d
    where d.user_id = u.id
  )
on conflict (user_id) do nothing;

create or replace function private.yufa_initial_baseline_authorized()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select
    (select auth.uid()) is not null
    and private.yufa_current_device_session_active()
    and exists (
      select 1
      from auth.users as u
      join private.yufa_initial_baseline_bootstrap as b
        on b.user_id = u.id
      where u.id = (select auth.uid())
        and u.email_confirmed_at is not null
        and b.status = 'pending'
    )
    and not exists (
      select 1
      from public.yufa_user_data as d
      where d.user_id = (select auth.uid())
    );
$function$;

create or replace function private.yufa_consume_initial_baseline_authorization()
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := (select auth.uid());
begin
  if v_user_id is null
     or not private.yufa_current_device_session_active()
     or not exists (
       select 1
       from auth.users as u
       where u.id = v_user_id
         and u.email_confirmed_at is not null
     )
     or not exists (
       select 1
       from public.yufa_user_data as d
       where d.user_id = v_user_id
     ) then
    return false;
  end if;

  update private.yufa_initial_baseline_bootstrap as b
     set status = 'consumed',
         consumed_at = pg_catalog.now()
   where b.user_id = v_user_id
     and b.status = 'pending';

  return found;
end;
$function$;

revoke all on function private.yufa_initial_baseline_authorized() from public, anon, service_role;
revoke all on function private.yufa_consume_initial_baseline_authorization() from public, anon, service_role;
grant execute on function private.yufa_initial_baseline_authorized() to authenticated;
grant execute on function private.yufa_consume_initial_baseline_authorization() to authenticated;

-- Preserve the existing RPC contract and revision protection. Revision zero is
-- now reserved for a verified, active device creating a genuinely empty baseline.
create or replace function public.yufa_save_my_data(
  p_state jsonb,
  p_reports jsonb,
  p_onboarding_complete boolean,
  p_expected_revision bigint
)
returns table(
  ok boolean,
  code text,
  revision bigint,
  updated_at timestamptz
)
language plpgsql
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_revision bigint;
  v_updated_at timestamptz;
begin
  if v_user_id is null then
    return query
      select false, 'AUTH_REQUIRED'::text, null::bigint, null::timestamptz;
    return;
  end if;

  if not private.yufa_current_device_session_active() then
    return query
      select false, 'ACTIVE_DEVICE_SESSION_REQUIRED'::text,
             null::bigint, null::timestamptz;
    return;
  end if;

  if p_state is null
     or pg_catalog.jsonb_typeof(p_state) <> 'object'
     or p_reports is null
     or pg_catalog.jsonb_typeof(p_reports) <> 'array'
     or p_expected_revision is null
     or p_expected_revision < 0 then
    return query
      select false, 'INVALID_PAYLOAD'::text, null::bigint, null::timestamptz;
    return;
  end if;

  if p_expected_revision = 0 then
    if exists (
      select 1
      from public.yufa_user_data as d
      where d.user_id = v_user_id
    ) then
      return query
        select false, 'REVISION_CONFLICT'::text, null::bigint, null::timestamptz;
      return;
    end if;

    if not private.yufa_initial_baseline_authorized() then
      return query
        select false, 'INITIAL_BASELINE_NOT_AUTHORIZED'::text, null::bigint, null::timestamptz;
      return;
    end if;

    if p_reports is distinct from '[]'::jsonb
       or coalesce(p_onboarding_complete, false) is distinct from false
       or p_state -> 'wallets' is distinct from '[]'::jsonb
       or p_state -> 'transactions' is distinct from '[]'::jsonb
       or p_state -> 'budgets' is distinct from '[]'::jsonb
       or p_state -> 'bills' is distinct from '[]'::jsonb
       or p_state -> 'debts' is distinct from '[]'::jsonb
       or p_state -> 'dreams' is distinct from '[]'::jsonb
       or p_state -> 'customCategories' is distinct from '[]'::jsonb
       or p_state #> '{profile,monthlyIncome}' is distinct from '0'::jsonb
       or p_state #> '{license,activated}' is distinct from 'false'::jsonb then
      return query
        select false, 'INITIAL_BASELINE_MUST_BE_EMPTY'::text, null::bigint, null::timestamptz;
      return;
    end if;

    insert into public.yufa_user_data (
      user_id, state, reports, onboarding_complete,
      revision, created_at, updated_at
    )
    values (
      v_user_id, p_state, p_reports,
      false,
      1, pg_catalog.now(), pg_catalog.now()
    )
    on conflict (user_id) do nothing
    returning yufa_user_data.revision, yufa_user_data.updated_at
      into v_revision, v_updated_at;

    if v_revision is not null
       and not private.yufa_consume_initial_baseline_authorization() then
      raise exception 'INITIAL_BASELINE_AUTHORIZATION_CONSUME_FAILED'
        using errcode = '42501';
    end if;
  else
    update public.yufa_user_data as d
       set state = p_state,
           reports = p_reports,
           onboarding_complete = coalesce(p_onboarding_complete, false),
           revision = d.revision + 1,
           updated_at = pg_catalog.now()
     where d.user_id = v_user_id
       and d.revision = p_expected_revision
    returning d.revision, d.updated_at
      into v_revision, v_updated_at;
  end if;

  if v_revision is null then
    return query
      select false, 'REVISION_CONFLICT'::text, null::bigint, null::timestamptz;
    return;
  end if;

  return query
    select true, 'SAVED'::text, v_revision, v_updated_at;
end;
$function$;

-- Keep the existing authenticated-only execution grant; do not broaden it.
revoke all on function public.yufa_save_my_data(jsonb, jsonb, boolean, bigint) from public, anon;
grant execute on function public.yufa_save_my_data(jsonb, jsonb, boolean, bigint) to authenticated;
