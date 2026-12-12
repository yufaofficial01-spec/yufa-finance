-- The server-side push dispatcher may enumerate account state through PostgREST
-- using the service_role key. Grant only the server role the required read access.
-- RLS remains enabled and no client-role privileges are changed.
-- GRANT is idempotent, so staging replays and migration repair are safe.
grant select on table public.yufa_user_data to service_role;
