-- The legacy agenda staging Worker directly enumerated yufa_user_data with a
-- service_role key and was found targeting the live database. That Worker has
-- been isolated and its service-role secret and cron trigger removed.
-- The current Worker reads a user's own state with the authenticated session;
-- the Edge Function uses narrowly scoped RPCs for push candidates.
-- Do not grant service_role broad access to all financial state.
revoke select on table public.yufa_user_data from service_role;
