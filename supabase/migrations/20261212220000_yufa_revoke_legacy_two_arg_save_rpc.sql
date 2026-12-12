-- Retire the legacy two-argument save RPC.
-- The active application uses the four-argument RPC, which also validates FX proofs,
-- reports shape, onboarding state, and revision. The older overload bypasses those
-- checks and must not remain callable by browser roles.
revoke all on function public.yufa_save_my_data(jsonb, bigint)
  from public, anon, authenticated;

comment on function public.yufa_save_my_data(jsonb, bigint) is
  'Legacy compatibility stub; browser execution revoked. Use the guarded four-argument RPC.';
