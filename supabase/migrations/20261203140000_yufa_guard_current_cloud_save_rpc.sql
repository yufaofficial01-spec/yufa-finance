-- Guard the four-argument cloud-save RPC used by the current application.
-- Keep its return contract and optimistic-revision behavior unchanged.
-- The restrictive RLS policy remains an independent authorization boundary.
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
    insert into public.yufa_user_data (
      user_id, state, reports, onboarding_complete,
      revision, created_at, updated_at
    )
    values (
      v_user_id, p_state, p_reports,
      coalesce(p_onboarding_complete, false),
      1, pg_catalog.now(), pg_catalog.now()
    )
    on conflict (user_id) do nothing
    returning yufa_user_data.revision, yufa_user_data.updated_at
      into v_revision, v_updated_at;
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
