-- Prevent ownership reassignment and membership identity changes through the client.
revoke update on table public.yufa_family_spaces from authenticated;
grant update(name, updated_at) on table public.yufa_family_spaces to authenticated;
revoke update on table public.yufa_family_members from authenticated;
grant update(role) on table public.yufa_family_members to authenticated;

-- Server stamps family revisions and editor identity; clients cannot choose either.
create or replace function private.yufa_family_stamp_data()
returns trigger language plpgsql set search_path=''
as $$
begin
  if tg_op='INSERT' then
    if new.revision<>0 then raise exception 'FAMILY_REVISION_INVALID' using errcode='22023'; end if;
    new.updated_by := (select auth.uid());
    new.updated_at := now();
  else
    if new.revision<>old.revision+1 then raise exception 'FAMILY_REVISION_INVALID' using errcode='40001'; end if;
    new.updated_by := (select auth.uid());
    new.updated_at := now();
  end if;
  return new;
end;
$$;
revoke all on function private.yufa_family_stamp_data() from public, anon, authenticated;
drop trigger if exists yufa_family_data_revision_guard on public.yufa_family_data;
create trigger yufa_family_data_revision_guard
  before insert or update on public.yufa_family_data
  for each row execute function private.yufa_family_stamp_data();

drop policy if exists "Editors can update shared finance data" on public.yufa_family_data;
create policy "Editors can update shared finance data" on public.yufa_family_data
  for update to authenticated
  using (private.yufa_family_has_role(family_id,array['owner','admin','editor']))
  with check (private.yufa_family_has_role(family_id,array['owner','admin','editor']) and updated_by=(select auth.uid()));
