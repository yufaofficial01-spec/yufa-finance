-- Per-account device history. No finance data or existing auth/session tables are modified.
create table if not exists public.yufa_account_devices (
  user_id uuid not null references auth.users(id) on delete cascade,
  device_id text not null check (char_length(device_id) between 32 and 64),
  device_name text not null check (char_length(device_name) between 1 and 120),
  device_type text not null check (device_type in ('Ponsel', 'Tablet', 'Desktop')),
  browser text not null check (char_length(browser) between 1 and 80),
  operating_system text not null check (char_length(operating_system) between 1 and 80),
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  primary key (user_id, device_id)
);

alter table public.yufa_account_devices enable row level security;

drop policy if exists "Users can read their own device history" on public.yufa_account_devices;
create policy "Users can read their own device history"
  on public.yufa_account_devices for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can register their own devices" on public.yufa_account_devices;
create policy "Users can register their own devices"
  on public.yufa_account_devices for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update their own device history" on public.yufa_account_devices;
create policy "Users can update their own device history"
  on public.yufa_account_devices for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

revoke all on public.yufa_account_devices from anon;
grant select, insert, update on public.yufa_account_devices to authenticated;

create index if not exists yufa_account_devices_user_last_seen_idx
  on public.yufa_account_devices (user_id, last_seen_at desc);
