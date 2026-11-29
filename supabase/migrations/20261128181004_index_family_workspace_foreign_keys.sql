-- Cover family workspace foreign keys identified by Supabase performance advisor.
create index if not exists yufa_family_spaces_owner_idx on public.yufa_family_spaces(owner_id);
create index if not exists yufa_family_data_updated_by_idx on public.yufa_family_data(updated_by);
create index if not exists yufa_family_invitations_created_by_idx on public.yufa_family_invitations(created_by);
create index if not exists yufa_family_invitations_accepted_by_idx on public.yufa_family_invitations(accepted_by);
