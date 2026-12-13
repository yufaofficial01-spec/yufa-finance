-- The agenda-push-dispatch Edge Function uses the server-only service_role key
-- to enumerate approved recipients. Keep RLS enabled for client roles; grant only
-- the server role the table-level read required by its PostgREST query.
grant select on table public.yufa_account_approvals to service_role;

comment on table public.yufa_account_approvals is
  'Account approval metadata. Client reads remain constrained by RLS; server-side push dispatch uses service_role to enumerate approved recipients.';
