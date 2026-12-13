-- Bootstrap the core per-user cloud snapshot table used by every later migration.
-- This baseline was historically created directly in Supabase and was missing from
-- the repository migration chain. Keep the DDL additive and data-preserving.
--
-- The initial save RPC is deliberately unavailable until the later guarded
-- migrations replace this fail-closed stub. This keeps a partially migrated
-- environment from accepting unvalidated financial writes.

create table if not exists public.yufa_user_data (
  user_id uuid not null,
  state jsonb not null,
  revision bigint not null default 0,
  updated_at timestamptz not null default now(),
  reports jsonb not null default '[]'::jsonb,
  onboarding_complete boolean not null default false,
  created_at timestamptz not null default now(),
  constraint yufa_user_data_pkey primary key (user_id),
  constraint yufa_user_data_user_id_fkey
    foreign key (user_id) references auth.users(id) on delete cascade,
  constraint yufa_user_data_state_check
    check (jsonb_typeof(state) = 'object'),
  constraint yufa_user_data_reports_is_array
    check (jsonb_typeof(reports) = 'array'),
  constraint yufa_user_data_revision_check
    check (revision >= 0)
);

alter table public.yufa_user_data enable row level security;

drop policy if exists "Users can read own YUFA data" on public.yufa_user_data;
create policy "Users can read own YUFA data"
  on public.yufa_user_data
  for select to authenticated
  using ((select auth.uid()) = user_id);

grant select on table public.yufa_user_data to authenticated;

-- Existing installations created this table outside the tracked migration chain.
-- Never replace an already-deployed save RPC: the guarded four-argument version
-- may already be serving live authenticated clients on dev.
do $baseline$
begin
  if to_regprocedure('public.yufa_save_my_data(jsonb,jsonb,boolean,bigint)') is null then
    execute $definition$
      create function public.yufa_save_my_data(
        p_state jsonb,
        p_reports jsonb,
        p_onboarding_complete boolean,
        p_expected_revision bigint
      )
      returns table (
        ok boolean,
        code text,
        revision bigint,
        updated_at timestamptz
      )
      language plpgsql
      security invoker
      set search_path = ''
      as $function$
      begin
        raise exception 'YUFA_SCHEMA_MIGRATION_INCOMPLETE'
          using errcode = '55000';
      end;
      $function$
    $definition$;
    execute 'revoke all on function public.yufa_save_my_data(jsonb,jsonb,boolean,bigint) from public, anon';
    execute 'grant execute on function public.yufa_save_my_data(jsonb,jsonb,boolean,bigint) to authenticated';
  end if;
end;
$baseline$;
