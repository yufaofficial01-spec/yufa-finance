-- Staging-only isolation guard: Admin Center identity is production-specific.
-- The staging Supabase project must not carry or expose the production admin RPC.
-- This drops only the unused admin overview function; device/session RPCs remain intact.
DROP FUNCTION IF EXISTS private.yufa_admin_overview();
