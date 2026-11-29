-- Safe, non-destructive hardening for the existing YUFA per-user data table.
-- Existing SELECT policy is preserved. Each authenticated user may only
-- INSERT or UPDATE the row whose user_id equals auth.uid().
create policy "Users can insert own YUFA data"
  on public.yufa_user_data
  for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy "Users can update own YUFA data"
  on public.yufa_user_data
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

grant insert, update on table public.yufa_user_data to authenticated;

-- RLS policies now enforce ownership for direct writes, so the save RPC
-- no longer needs elevated SECURITY DEFINER privileges.
alter function public.yufa_save_my_data(jsonb, jsonb, boolean, bigint)
  security invoker;
