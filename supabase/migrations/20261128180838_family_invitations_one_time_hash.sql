-- Secure one-time family invitation codes. Only a SHA-256 digest is stored.
create table if not exists public.yufa_family_invitations (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.yufa_family_spaces(id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[a-f0-9]{64}$'),
  role text not null check (role in ('admin','editor','viewer')),
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  accepted_by uuid references auth.users(id) on delete set null,
  accepted_at timestamptz,
  check (expires_at > created_at)
);
create index if not exists yufa_family_invites_family_idx on public.yufa_family_invitations(family_id, expires_at);
alter table public.yufa_family_invitations enable row level security;
create policy "Family admins can create invitations" on public.yufa_family_invitations
  for insert to authenticated with check (created_by = (select auth.uid()) and private.yufa_family_has_role(family_id, array['owner','admin']));
create policy "Family admins can read invitations" on public.yufa_family_invitations
  for select to authenticated using (private.yufa_family_has_role(family_id, array['owner','admin']));
grant select, insert on public.yufa_family_invitations to authenticated;

create or replace function private.yufa_family_accept_invitation(p_token_hash text)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_invite public.yufa_family_invitations%rowtype;
begin
  if (select auth.uid()) is null then raise exception 'AUTH_REQUIRED' using errcode='42501'; end if;
  if p_token_hash !~ '^[a-f0-9]{64}$' then raise exception 'INVITE_INVALID' using errcode='22023'; end if;
  select * into v_invite from public.yufa_family_invitations
    where token_hash=p_token_hash and accepted_at is null and expires_at > now()
    for update;
  if not found then raise exception 'INVITE_INVALID_OR_EXPIRED' using errcode='22023'; end if;
  insert into public.yufa_family_members(family_id,user_id,role)
    values(v_invite.family_id,(select auth.uid()),v_invite.role)
    on conflict(family_id,user_id) do nothing;
  update public.yufa_family_invitations
    set accepted_by=(select auth.uid()), accepted_at=now()
    where id=v_invite.id;
  return jsonb_build_object('ok',true,'family_id',v_invite.family_id,'role',v_invite.role);
end;
$$;
revoke all on function private.yufa_family_accept_invitation(text) from public,anon;
grant execute on function private.yufa_family_accept_invitation(text) to authenticated;

