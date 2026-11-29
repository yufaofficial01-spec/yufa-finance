-- Remove non-DML privileges from all YUFA public tables.
-- Anonymous clients have no legitimate direct table access.
revoke all privileges on table
  public.yufa_user_data,
  public.yufa_family_spaces,
  public.yufa_family_members,
  public.yufa_family_data,
  public.yufa_family_invitations
from anon;

-- Preserve the existing authenticated CRUD grants and RLS policies,
-- but remove privileges that are not needed by the browser application.
revoke truncate, references, trigger, maintain on table
  public.yufa_user_data,
  public.yufa_family_spaces,
  public.yufa_family_members,
  public.yufa_family_data,
  public.yufa_family_invitations
from authenticated, service_role;

-- New public objects created by the migration owner are opt-in.
-- Explicit grants must be added alongside any future exposed table/function.
alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  revoke all on sequences from anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  revoke execute on functions from public, anon, authenticated, service_role;
