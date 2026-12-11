-- Open registration with Supabase email verification and developer approval.
-- Existing verified users are grandfathered as approved to prevent a rollout lockout.
-- New Auth users enter pending_email_verification and move to pending_developer_approval
-- only when Supabase confirms the email. No payment, membership, or invitation is involved.

begin;

create table if not exists public.yufa_account_approvals (
  user_id uuid primary key references auth.users(id) on delete cascade,
  status text not null
    check (status in (
      'pending_email_verification',
      'pending_developer_approval',
      'approved',
      'rejected',
      'suspended'
    )),
  email_verified_at timestamptz,
  approval_requested_at timestamptz,
  decided_at timestamptz,
  decided_by uuid references auth.users(id) on delete set null,
  decision_reason text,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now()
);

create index if not exists yufa_account_approvals_status_requested_idx
  on public.yufa_account_approvals (status, approval_requested_at desc);

alter table public.yufa_account_approvals enable row level security;
revoke all on table public.yufa_account_approvals from public, anon, authenticated, service_role;
grant select on table public.yufa_account_approvals to authenticated;

drop policy if exists yufa_account_approvals_read_own on public.yufa_account_approvals;
create policy yufa_account_approvals_read_own
  on public.yufa_account_approvals
  for select to authenticated
  using (user_id = (select auth.uid()));

create table if not exists public.yufa_account_approval_audit (
  id bigint generated always as identity primary key,
  actor_user_id uuid references auth.users(id) on delete set null,
  actor_email text not null,
  target_user_id uuid not null,
  target_email text not null,
  action text not null,
  previous_status text,
  new_status text,
  reason text,
  result text not null default 'success'
    check (result in ('success', 'blocked')),
  occurred_at timestamptz not null default pg_catalog.now()
);

create index if not exists yufa_account_approval_audit_occurred_idx
  on public.yufa_account_approval_audit (occurred_at desc);

alter table public.yufa_account_approval_audit enable row level security;
revoke all on table public.yufa_account_approval_audit from public, anon, authenticated, service_role;

create or replace function private.yufa_sync_account_approval_from_auth()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if tg_op = 'INSERT' then
    insert into public.yufa_account_approvals (
      user_id, status, email_verified_at, approval_requested_at, created_at, updated_at
    )
    values (
      new.id,
      case
        when new.email_confirmed_at is not null
         and pg_catalog.lower(new.email) = 'yusrulfalahh@gmail.com'
          then 'approved'
        else 'pending_email_verification'
      end,
      case
        when new.email_confirmed_at is not null
         and pg_catalog.lower(new.email) = 'yusrulfalahh@gmail.com'
          then new.email_confirmed_at
        else null
      end,
      null,
      coalesce(new.created_at, pg_catalog.now()),
      pg_catalog.now()
    )
    on conflict (user_id) do nothing;
    return new;
  end if;

  -- A changed address is a new identity-verification event. Never carry approval
  -- across email addresses, even if Auth temporarily retains the old confirmation timestamp.
  if new.email is distinct from old.email then
    insert into public.yufa_account_approvals (
      user_id, status, email_verified_at, approval_requested_at, created_at, updated_at
    )
    values (
      new.id,
      'pending_email_verification',
      null,
      null,
      coalesce(new.created_at, pg_catalog.now()),
      pg_catalog.now()
    )
    on conflict (user_id) do update
      set status = 'pending_email_verification',
          email_verified_at = null,
          approval_requested_at = null,
          decided_at = null,
          decided_by = null,
          decision_reason = null,
          updated_at = pg_catalog.now();
    return new;
  end if;

  if new.email_confirmed_at is distinct from old.email_confirmed_at then
    insert into public.yufa_account_approvals (
      user_id, status, email_verified_at, approval_requested_at, created_at, updated_at
    )
    values (
      new.id,
      case
        when new.email_confirmed_at is null then 'pending_email_verification'
        when pg_catalog.lower(new.email) = 'yusrulfalahh@gmail.com' then 'approved'
        else 'pending_developer_approval'
      end,
      new.email_confirmed_at,
      new.email_confirmed_at,
      coalesce(new.created_at, pg_catalog.now()),
      pg_catalog.now()
    )
    on conflict (user_id) do update
      set status = case
            when excluded.email_verified_at is null
              then 'pending_email_verification'
            when pg_catalog.lower(new.email) = 'yusrulfalahh@gmail.com'
              then 'approved'
            when public.yufa_account_approvals.status = 'pending_email_verification'
              then 'pending_developer_approval'
            else public.yufa_account_approvals.status
          end,
          email_verified_at = excluded.email_verified_at,
          approval_requested_at = case
            when excluded.email_verified_at is null
              then null
            when public.yufa_account_approvals.status = 'pending_email_verification'
              then coalesce(
                public.yufa_account_approvals.approval_requested_at,
                excluded.email_verified_at
              )
            else public.yufa_account_approvals.approval_requested_at
          end,
          updated_at = pg_catalog.now();
  end if;

  return new;
end;
$function$;

revoke all on function private.yufa_sync_account_approval_from_auth()
  from public, anon, authenticated, service_role;

drop trigger if exists yufa_sync_account_approval_from_auth on auth.users;
create trigger yufa_sync_account_approval_from_auth
  after insert or update of email, email_confirmed_at on auth.users
  for each row
  execute function private.yufa_sync_account_approval_from_auth();

-- Preserve access for every account that was already verified before this gate.
-- This changes only access-control metadata; it never touches financial snapshots.
insert into public.yufa_account_approvals (
  user_id, status, email_verified_at, created_at, updated_at
)
select
  u.id,
  case
    when u.email_confirmed_at is null then 'pending_email_verification'
    else 'approved'
  end,
  u.email_confirmed_at,
  coalesce(u.created_at, pg_catalog.now()),
  pg_catalog.now()
from auth.users u
on conflict (user_id) do nothing;

create or replace function private.yufa_current_account_approved()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from auth.users u
    join public.yufa_account_approvals a on a.user_id = u.id
    where u.id = (select auth.uid())
      and u.email_confirmed_at is not null
      and a.status = 'approved'
  );
$function$;

revoke all on function private.yufa_current_account_approved()
  from public, anon, service_role;
grant execute on function private.yufa_current_account_approved()
  to authenticated;

-- The central finance snapshot is the cloud source of truth. A restrictive RLS
-- policy composes with existing owner and active-device policies, so even direct
-- PostgREST/RPC access cannot read or mutate finance data before approval.
alter table public.yufa_user_data enable row level security;

drop policy if exists yufa_user_data_requires_approved_account on public.yufa_user_data;
create policy yufa_user_data_requires_approved_account
  on public.yufa_user_data
  as restrictive
  for all to authenticated
  using (private.yufa_current_account_approved())
  with check (private.yufa_current_account_approved());

create or replace function public.yufa_get_my_account_approval()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := (select auth.uid());
  v_result jsonb;
begin
  if v_user_id is null then
    raise exception 'AUTH_REQUIRED' using errcode = '42501';
  end if;

  select pg_catalog.jsonb_build_object(
    'user_id', u.id,
    'name', coalesce(
      nullif(pg_catalog.btrim(u.raw_user_meta_data ->> 'full_name'), ''),
      nullif(pg_catalog.btrim(u.raw_user_meta_data ->> 'name'), ''),
      ''
    ),
    'email', u.email,
    'email_verified', u.email_confirmed_at is not null,
    'email_verified_at', u.email_confirmed_at,
    'status', case
      when u.email_confirmed_at is null then 'pending_email_verification'
      else a.status
    end,
    'approval_requested_at', a.approval_requested_at,
    'decided_at', a.decided_at,
    'decision_reason', a.decision_reason
  )
  into v_result
  from auth.users u
  join public.yufa_account_approvals a on a.user_id = u.id
  where u.id = v_user_id;

  if v_result is null then
    raise exception 'ACCOUNT_APPROVAL_RECORD_MISSING' using errcode = 'P0002';
  end if;

  return v_result;
end;
$function$;

revoke all on function public.yufa_get_my_account_approval() from public, anon;
grant execute on function public.yufa_get_my_account_approval() to authenticated;

create or replace function private.yufa_admin_overview()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_admin_id uuid := (select auth.uid());
  v_result jsonb;
begin
  if v_admin_id is null
     or not private.yufa_current_device_session_active()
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
    'pending_email_verification', (
      select pg_catalog.count(*)
      from public.yufa_account_approvals a
      join auth.users u on u.id = a.user_id
      where u.email_confirmed_at is null
    ),
    'pending_developer_approval', (
      select pg_catalog.count(*)
      from public.yufa_account_approvals a
      join auth.users u on u.id = a.user_id
      where u.email_confirmed_at is not null
        and a.status = 'pending_developer_approval'
    ),
    'approved', (
      select pg_catalog.count(*)
      from public.yufa_account_approvals
      where status = 'approved'
    ),
    'rejected', (
      select pg_catalog.count(*)
      from public.yufa_account_approvals
      where status = 'rejected'
    ),
    'suspended', (
      select pg_catalog.count(*)
      from public.yufa_account_approvals
      where status = 'suspended'
    ),
    'users', coalesce((
      select pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'id', u.id,
          'name', coalesce(
            nullif(pg_catalog.btrim(u.raw_user_meta_data ->> 'full_name'), ''),
            nullif(pg_catalog.btrim(u.raw_user_meta_data ->> 'name'), ''),
            ''
          ),
          'email', u.email,
          'created_at', u.created_at,
          'email_confirmed_at', u.email_confirmed_at,
          'last_sign_in_at', u.last_sign_in_at,
          'approval_status', case
            when u.email_confirmed_at is null then 'pending_email_verification'
            else coalesce(a.status, 'pending_developer_approval')
          end,
          'approval_requested_at', a.approval_requested_at,
          'approval_decided_at', a.decided_at,
          'approval_decided_by', a.decided_by,
          'approval_reason', a.decision_reason,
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
            join auth.sessions s
              on s.id = ds.session_id
             and s.user_id = ds.user_id
             and (s.not_after is null or s.not_after > pg_catalog.now())
            where ds.user_id = u.id
              and ds.status = 'active'
              and ds.last_seen_at >= pg_catalog.now() - interval '2 minutes'
              and d.last_seen_at >= pg_catalog.now() - interval '2 minutes'
          )
        )
        order by u.created_at desc
      )
      from auth.users u
      left join public.yufa_account_approvals a on a.user_id = u.id
    ), '[]'::jsonb),
    'approval_audit', coalesce((
      select pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'id', audit.id,
          'actor_user_id', audit.actor_user_id,
          'actor_email', audit.actor_email,
          'target_user_id', audit.target_user_id,
          'target_email', audit.target_email,
          'action', audit.action,
          'previous_status', audit.previous_status,
          'new_status', audit.new_status,
          'reason', audit.reason,
          'result', audit.result,
          'occurred_at', audit.occurred_at
        )
        order by audit.occurred_at desc
      )
      from (
        select *
        from public.yufa_account_approval_audit
        order by occurred_at desc
        limit 100
      ) audit
    ), '[]'::jsonb)
  )
  into v_result;

  return v_result;
end;
$function$;

revoke all on function private.yufa_admin_overview()
  from public, anon, authenticated;
grant execute on function private.yufa_admin_overview()
  to authenticated;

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

create or replace function public.yufa_admin_manage_account(
  p_target_user_id uuid,
  p_action text,
  p_reason text default null,
  p_confirmation text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_admin_id uuid := (select auth.uid());
  v_target_email text;
  v_target_verified_at timestamptz;
  v_old_status text;
  v_new_status text;
  v_action text := pg_catalog.lower(pg_catalog.btrim(coalesce(p_action, '')));
  v_reason text := left(pg_catalog.btrim(coalesce(p_reason, '')), 500);
  v_audit_id bigint;
begin
  if v_admin_id is null
     or not private.yufa_current_device_session_active()
     or not exists (
       select 1
       from auth.users u
       where u.id = v_admin_id
         and pg_catalog.lower(u.email) = 'yusrulfalahh@gmail.com'
         and u.email_confirmed_at is not null
     ) then
    raise exception 'Admin access denied' using errcode = '42501';
  end if;

  if p_target_user_id is null then
    raise exception 'TARGET_USER_REQUIRED' using errcode = '22023';
  end if;

  if p_target_user_id = v_admin_id then
    raise exception 'ADMIN_SELF_MANAGEMENT_FORBIDDEN' using errcode = '42501';
  end if;

  select u.email, u.email_confirmed_at,
         coalesce(a.status, case when u.email_confirmed_at is null
                                 then 'pending_email_verification'
                                 else 'pending_developer_approval' end)
    into v_target_email, v_target_verified_at, v_old_status
  from auth.users u
  left join public.yufa_account_approvals a on a.user_id = u.id
  where u.id = p_target_user_id
  for update of u;

  if not found then
    raise exception 'TARGET_ACCOUNT_NOT_FOUND' using errcode = 'P0002';
  end if;

  if v_action = 'delete' then
    if lower(coalesce(p_confirmation, '')) <> lower(v_target_email) then
      raise exception 'DELETE_CONFIRMATION_MISMATCH' using errcode = '22023';
    end if;

    -- Family workspace ownership is protected by an existing RESTRICT FK.
    -- Refuse deletion until ownership has been transferred, preserving other members.
    if exists (
      select 1
      from public.yufa_family_spaces
      where owner_id = p_target_user_id
    ) then
      insert into public.yufa_account_approval_audit (
        actor_user_id, actor_email, target_user_id, target_email,
        action, previous_status, new_status, reason, result
      )
      values (
        v_admin_id, 'yusrulfalahh@gmail.com', p_target_user_id, v_target_email,
        'account.delete_blocked', v_old_status, v_old_status,
        coalesce(nullif(v_reason, ''), 'Account still owns a family workspace; transfer ownership first.'),
        'blocked'
      );
      return pg_catalog.jsonb_build_object(
        'ok', false,
        'code', 'ACCOUNT_OWNS_FAMILY_WORKSPACE',
        'message', 'Transfer or remove the owned family workspace before deleting this account.'
      );
    end if;

    insert into public.yufa_account_approval_audit (
      actor_user_id, actor_email, target_user_id, target_email,
      action, previous_status, new_status, reason, result
    )
    values (
      v_admin_id, 'yusrulfalahh@gmail.com', p_target_user_id, v_target_email,
      'account.deleted', v_old_status, null,
      coalesce(nullif(v_reason, ''), 'Deleted by authorized administrator after typed-email confirmation.'),
      'success'
    )
    returning id into v_audit_id;

    begin
      -- Supabase Auth cascade removes only this user's own finance snapshot,
      -- device/session rows, and subscriptions. The audit row is intentionally
      -- not FK-linked to the target so it remains after deletion.
      delete from auth.users where id = p_target_user_id;
    exception
      when foreign_key_violation then
        update public.yufa_account_approval_audit
          set result = 'blocked',
              action = 'account.delete_blocked',
              reason = 'Deletion blocked by a protected relationship. Transfer ownership or resolve the relationship first.'
        where id = v_audit_id;
        return pg_catalog.jsonb_build_object(
          'ok', false,
          'code', 'ACCOUNT_DELETE_RESTRICTED',
          'message', 'A protected relationship prevents deletion. No account or financial data was deleted.'
        );
    end;

    return pg_catalog.jsonb_build_object(
      'ok', true,
      'action', 'delete',
      'target_user_id', p_target_user_id,
      'data_policy', 'Only the target account and records linked to that Auth user are deleted; the administrative audit record is retained.'
    );
  end if;

  if v_action = 'approve' then
    if v_target_verified_at is null then
      raise exception 'EMAIL_VERIFICATION_REQUIRED' using errcode = '42501';
    end if;
    v_new_status := 'approved';
  elsif v_action = 'reject' then
    v_new_status := 'rejected';
  elsif v_action = 'suspend' then
    v_new_status := 'suspended';
  elsif v_action = 'revoke' then
    if v_old_status <> 'approved' then
      raise exception 'ACCOUNT_NOT_APPROVED' using errcode = '55000';
    end if;
    v_new_status := 'pending_developer_approval';
  else
    raise exception 'INVALID_ADMIN_ACTION' using errcode = '22023';
  end if;

  insert into public.yufa_account_approvals (
    user_id, status, email_verified_at, approval_requested_at, created_at, updated_at
  )
  values (
    p_target_user_id,
    v_new_status,
    v_target_verified_at,
    case when v_target_verified_at is not null then v_target_verified_at else null end,
    pg_catalog.now(),
    pg_catalog.now()
  )
  on conflict (user_id) do update
    set status = excluded.status,
        email_verified_at = excluded.email_verified_at,
        decided_at = pg_catalog.now(),
        decided_by = v_admin_id,
        decision_reason = nullif(v_reason, ''),
        updated_at = pg_catalog.now();

  update public.yufa_account_approvals
    set decided_at = pg_catalog.now(),
        decided_by = v_admin_id,
        decision_reason = nullif(v_reason, ''),
        updated_at = pg_catalog.now()
  where user_id = p_target_user_id;

  insert into public.yufa_account_approval_audit (
    actor_user_id, actor_email, target_user_id, target_email,
    action, previous_status, new_status, reason, result
  )
  values (
    v_admin_id,
    'yusrulfalahh@gmail.com',
    p_target_user_id,
    v_target_email,
    case v_action
      when 'approve' then 'account.approved'
      when 'reject' then 'account.rejected'
      when 'suspend' then 'account.suspended'
      when 'revoke' then 'account.approval_revoked'
    end,
    v_old_status,
    v_new_status,
    nullif(v_reason, ''),
    'success'
  );

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'action', v_action,
    'target_user_id', p_target_user_id,
    'previous_status', v_old_status,
    'status', v_new_status
  );
end;
$function$;

revoke all on function public.yufa_admin_manage_account(uuid, text, text, text)
  from public, anon;
grant execute on function public.yufa_admin_manage_account(uuid, text, text, text)
  to authenticated;


-- Legacy Family Workspace tables are retained but must obey the same account gate.
-- Restrictive policies compose with existing owner/member and device policies.
alter table public.yufa_family_spaces enable row level security;
alter table public.yufa_family_members enable row level security;
alter table public.yufa_family_data enable row level security;
alter table public.yufa_family_invitations enable row level security;

drop policy if exists yufa_family_spaces_requires_approved_account on public.yufa_family_spaces;
create policy yufa_family_spaces_requires_approved_account
  on public.yufa_family_spaces as restrictive for all to authenticated
  using (private.yufa_current_account_approved())
  with check (private.yufa_current_account_approved());

drop policy if exists yufa_family_members_requires_approved_account on public.yufa_family_members;
create policy yufa_family_members_requires_approved_account
  on public.yufa_family_members as restrictive for all to authenticated
  using (private.yufa_current_account_approved())
  with check (private.yufa_current_account_approved());

drop policy if exists yufa_family_data_requires_approved_account on public.yufa_family_data;
create policy yufa_family_data_requires_approved_account
  on public.yufa_family_data as restrictive for all to authenticated
  using (private.yufa_current_account_approved())
  with check (private.yufa_current_account_approved());

drop policy if exists yufa_family_invitations_requires_approved_account on public.yufa_family_invitations;
create policy yufa_family_invitations_requires_approved_account
  on public.yufa_family_invitations as restrictive for all to authenticated
  using (private.yufa_current_account_approved())
  with check (private.yufa_current_account_approved());

-- The legacy invitation-acceptance SECURITY DEFINER function bypasses table RLS.
-- Keep its behavior for approved users while failing closed for other accounts.
create or replace function private.yufa_family_accept_invitation(p_token_hash text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_invite public.yufa_family_invitations%rowtype;
begin
  if auth.uid() is null
     or not private.yufa_current_account_approved()
     or not private.yufa_current_device_session_active() then
    raise exception 'APPROVED_ACCOUNT_AND_ACTIVE_DEVICE_REQUIRED' using errcode = '42501';
  end if;
  if p_token_hash !~ '^[a-f0-9]{64}$' then
    raise exception 'INVITE_INVALID' using errcode = '22023';
  end if;
  select * into v_invite
  from public.yufa_family_invitations
  where token_hash = p_token_hash and accepted_at is null and expires_at > pg_catalog.now()
  for update;
  if not found then raise exception 'INVITE_INVALID_OR_EXPIRED' using errcode = '22023'; end if;
  insert into public.yufa_family_members(family_id,user_id,role)
  values(v_invite.family_id,auth.uid(),v_invite.role)
  on conflict(family_id,user_id) do nothing;
  update public.yufa_family_invitations
  set accepted_by = auth.uid(), accepted_at = pg_catalog.now()
  where id = v_invite.id;
  return pg_catalog.jsonb_build_object('ok',true,'family_id',v_invite.family_id,'role',v_invite.role);
end;
$function$;

commit;
