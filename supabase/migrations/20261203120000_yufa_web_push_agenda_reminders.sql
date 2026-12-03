-- Server-managed Web Push subscriptions and idempotent agenda reminder deliveries.
-- This migration adds notification metadata only; existing financial rows are untouched.

create table if not exists public.yufa_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique check (char_length(endpoint) between 1 and 2048),
  device_id text not null check (char_length(device_id) between 32 and 64),
  p256dh text not null check (char_length(p256dh) between 1 and 256),
  auth text not null check (char_length(auth) between 1 and 256),
  subscription jsonb not null check (jsonb_typeof(subscription) = 'object'),
  is_active boolean not null default true,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint yufa_push_subscriptions_device_fk
    foreign key (user_id, device_id)
    references public.yufa_account_devices(user_id, device_id)
    on delete cascade
);

alter table public.yufa_push_subscriptions enable row level security;

drop policy if exists "Users can read their own push subscriptions" on public.yufa_push_subscriptions;
create policy "Users can read their own push subscriptions"
  on public.yufa_push_subscriptions for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can register their own push subscriptions" on public.yufa_push_subscriptions;
create policy "Users can register their own push subscriptions"
  on public.yufa_push_subscriptions for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update their own push subscriptions" on public.yufa_push_subscriptions;
create policy "Users can update their own push subscriptions"
  on public.yufa_push_subscriptions for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can remove their own push subscriptions" on public.yufa_push_subscriptions;
create policy "Users can remove their own push subscriptions"
  on public.yufa_push_subscriptions for delete to authenticated
  using ((select auth.uid()) = user_id);

revoke all on public.yufa_push_subscriptions from anon;
grant select, insert, update, delete on public.yufa_push_subscriptions to authenticated;

create index if not exists yufa_push_subscriptions_user_idx
  on public.yufa_push_subscriptions (user_id);

create table if not exists public.yufa_agenda_reminder_deliveries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  agenda_id text not null check (char_length(agenda_id) between 1 and 160),
  reminder_type text not null check (reminder_type in ('30_minutes', 'start')),
  scheduled_for timestamptz not null,
  endpoint_hash text not null check (endpoint_hash ~ '^[a-f0-9]{64}$'),
  delivered_at timestamptz not null default now(),
  unique (user_id, agenda_id, reminder_type, scheduled_for, endpoint_hash)
);

alter table public.yufa_agenda_reminder_deliveries enable row level security;
revoke all on public.yufa_agenda_reminder_deliveries from anon, authenticated;
grant all on public.yufa_agenda_reminder_deliveries to service_role;

create index if not exists yufa_agenda_reminder_deliveries_scheduled_idx
  on public.yufa_agenda_reminder_deliveries (scheduled_for desc);
