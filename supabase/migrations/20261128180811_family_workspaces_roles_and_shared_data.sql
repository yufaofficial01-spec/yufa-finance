-- Additive family workspace foundation. Existing personal finance rows are untouched.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

create table if not exists public.yufa_family_spaces (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete restrict,
  name text not null check (char_length(btrim(name)) between 2 and 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.yufa_family_members (
  family_id uuid not null references public.yufa_family_spaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner','admin','editor','viewer')),
  joined_at timestamptz not null default now(),
  primary key (family_id, user_id)
);

create table if not exists public.yufa_family_data (
  family_id uuid primary key references public.yufa_family_spaces(id) on delete cascade,
  state jsonb not null default '{}'::jsonb check (jsonb_typeof(state) = 'object'),
  reports jsonb not null default '[]'::jsonb check (jsonb_typeof(reports) = 'array'),
  onboarding_complete boolean not null default false,
  revision bigint not null default 0 check (revision >= 0),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

create index if not exists yufa_family_members_user_idx on public.yufa_family_members(user_id);

create or replace function private.yufa_family_has_role(p_family_id uuid, p_roles text[] default null)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.yufa_family_members m
    where m.family_id = p_family_id
      and m.user_id = (select auth.uid())
      and (p_roles is null or m.role = any(p_roles))
  );
$$;
revoke all on function private.yufa_family_has_role(uuid, text[]) from public, anon;
grant execute on function private.yufa_family_has_role(uuid, text[]) to authenticated;

create or replace function private.yufa_family_add_owner()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.yufa_family_members(family_id, user_id, role)
  values (new.id, new.owner_id, 'owner');
  insert into public.yufa_family_data(family_id)
  values (new.id);
  return new;
end;
$$;
revoke all on function private.yufa_family_add_owner() from public, anon, authenticated;

drop trigger if exists yufa_family_create_owner_membership on public.yufa_family_spaces;
create trigger yufa_family_create_owner_membership
  after insert on public.yufa_family_spaces
  for each row execute function private.yufa_family_add_owner();

alter table public.yufa_family_spaces enable row level security;
alter table public.yufa_family_members enable row level security;
alter table public.yufa_family_data enable row level security;

 drop policy if exists "Family members can read their spaces" on public.yufa_family_spaces;
create policy "Family members can read their spaces" on public.yufa_family_spaces
  for select to authenticated
  using (private.yufa_family_has_role(id, null));
 drop policy if exists "Users can create a family space as owner" on public.yufa_family_spaces;
create policy "Users can create a family space as owner" on public.yufa_family_spaces
  for insert to authenticated with check (owner_id = (select auth.uid()));
 drop policy if exists "Family admins can update space details" on public.yufa_family_spaces;
create policy "Family admins can update space details" on public.yufa_family_spaces
  for update to authenticated
  using (private.yufa_family_has_role(id, array['owner','admin']))
  with check (private.yufa_family_has_role(id, array['owner','admin']));
 drop policy if exists "Only owners can delete family spaces" on public.yufa_family_spaces;
create policy "Only owners can delete family spaces" on public.yufa_family_spaces
  for delete to authenticated using (private.yufa_family_has_role(id, array['owner']));

 drop policy if exists "Family members can read membership" on public.yufa_family_members;
create policy "Family members can read membership" on public.yufa_family_members
  for select to authenticated using (private.yufa_family_has_role(family_id, null));
 drop policy if exists "Family admins can add non-owner members" on public.yufa_family_members;
create policy "Family admins can add non-owner members" on public.yufa_family_members
  for insert to authenticated
  with check (role <> 'owner' and private.yufa_family_has_role(family_id, array['owner','admin']));
 drop policy if exists "Family admins can update non-owner members" on public.yufa_family_members;
create policy "Family admins can update non-owner members" on public.yufa_family_members
  for update to authenticated
  using (role <> 'owner' and private.yufa_family_has_role(family_id, array['owner','admin']))
  with check (role <> 'owner' and private.yufa_family_has_role(family_id, array['owner','admin']));
 drop policy if exists "Family admins can remove non-owner members" on public.yufa_family_members;
create policy "Family admins can remove non-owner members" on public.yufa_family_members
  for delete to authenticated
  using (role <> 'owner' and private.yufa_family_has_role(family_id, array['owner','admin']));

 drop policy if exists "Family members can read shared finance data" on public.yufa_family_data;
create policy "Family members can read shared finance data" on public.yufa_family_data
  for select to authenticated using (private.yufa_family_has_role(family_id, null));
 drop policy if exists "Editors can create shared finance data" on public.yufa_family_data;
create policy "Editors can create shared finance data" on public.yufa_family_data
  for insert to authenticated
  with check (private.yufa_family_has_role(family_id, array['owner','admin','editor']));
 drop policy if exists "Editors can update shared finance data" on public.yufa_family_data;
create policy "Editors can update shared finance data" on public.yufa_family_data
  for update to authenticated
  using (private.yufa_family_has_role(family_id, array['owner','admin','editor']))
  with check (private.yufa_family_has_role(family_id, array['owner','admin','editor']));
 drop policy if exists "Admins can delete shared finance data" on public.yufa_family_data;
create policy "Admins can delete shared finance data" on public.yufa_family_data
  for delete to authenticated
  using (private.yufa_family_has_role(family_id, array['owner','admin']));

grant select, insert, update, delete on public.yufa_family_spaces to authenticated;
grant select, insert, update, delete on public.yufa_family_members to authenticated;
grant select, insert, update, delete on public.yufa_family_data to authenticated;
