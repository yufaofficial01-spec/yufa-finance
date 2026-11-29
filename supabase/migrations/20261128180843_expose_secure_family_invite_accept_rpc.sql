-- Exposed wrapper is SECURITY INVOKER; privileged lookup stays in private schema.
create or replace function public.yufa_family_accept_invitation(p_token_hash text)
returns jsonb language sql security invoker set search_path=''
as $$ select private.yufa_family_accept_invitation(p_token_hash) $$;
revoke all on function public.yufa_family_accept_invitation(text) from public, anon;
grant execute on function public.yufa_family_accept_invitation(text) to authenticated;
