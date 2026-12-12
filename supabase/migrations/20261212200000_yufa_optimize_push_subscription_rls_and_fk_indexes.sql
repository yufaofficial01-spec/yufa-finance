-- Keep push-subscription ownership policies indexed through initplan evaluation,
-- and add covering indexes for the device/approval foreign keys reported by advisors.
drop policy if exists "Users can read own push subscriptions" on public.yufa_push_subscriptions;
create policy "Users can read own push subscriptions"
  on public.yufa_push_subscriptions
  as permissive
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can register own push subscriptions" on public.yufa_push_subscriptions;
create policy "Users can register own push subscriptions"
  on public.yufa_push_subscriptions
  as permissive
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update own push subscriptions" on public.yufa_push_subscriptions;
create policy "Users can update own push subscriptions"
  on public.yufa_push_subscriptions
  as permissive
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete own push subscriptions" on public.yufa_push_subscriptions;
create policy "Users can delete own push subscriptions"
  on public.yufa_push_subscriptions
  as permissive
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

create index if not exists yufa_account_approval_audit_actor_user_id_idx
  on public.yufa_account_approval_audit (actor_user_id);
create index if not exists yufa_account_approvals_decided_by_idx
  on public.yufa_account_approvals (decided_by);
create index if not exists yufa_account_devices_revoked_by_idx
  on public.yufa_account_devices (revoked_by);
create index if not exists yufa_device_sessions_revoked_by_idx
  on public.yufa_device_sessions (revoked_by);
