-- YUFA Finance agenda Web Push persistence (development-safe, additive only).
create table if not exists public.yufa_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null,
  endpoint_hash text not null,
  p256dh text not null,
  auth_secret text not null,
  expiration_time timestamptz,
  device_label text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  constraint yufa_push_subscriptions_endpoint_hash_key unique (endpoint_hash),
  constraint yufa_push_subscriptions_key_material_nonempty check (
    length(endpoint) > 0 and length(endpoint_hash) = 64 and length(p256dh) > 0 and length(auth_secret) > 0
  )
);

create index if not exists yufa_push_subscriptions_user_id_idx
  on public.yufa_push_subscriptions(user_id);

alter table public.yufa_push_subscriptions enable row level security;

drop policy if exists "Users can read own push subscriptions" on public.yufa_push_subscriptions;
create policy "Users can read own push subscriptions"
  on public.yufa_push_subscriptions for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can register own push subscriptions" on public.yufa_push_subscriptions;
create policy "Users can register own push subscriptions"
  on public.yufa_push_subscriptions for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own push subscriptions" on public.yufa_push_subscriptions;
create policy "Users can update own push subscriptions"
  on public.yufa_push_subscriptions for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own push subscriptions" on public.yufa_push_subscriptions;
create policy "Users can delete own push subscriptions"
  on public.yufa_push_subscriptions for delete to authenticated
  using (auth.uid() = user_id);

create table if not exists public.yufa_push_delivery_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  agenda_id text not null,
  reminder_kind text not null check (reminder_kind in ('30_MINUTES', 'AT_START')),
  scheduled_for timestamptz not null,
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed', 'expired')),
  attempt_count integer not null default 0 check (attempt_count >= 0),
  sent_at timestamptz,
  last_error_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint yufa_push_delivery_ledger_idempotency_key
    unique (user_id, agenda_id, reminder_kind, scheduled_for)
);

create index if not exists yufa_push_delivery_ledger_due_idx
  on public.yufa_push_delivery_ledger(status, scheduled_for);

alter table public.yufa_push_delivery_ledger enable row level security;
-- Deliberately no authenticated policies on the delivery ledger:
-- only trusted server-side service-role operations may inspect or mutate delivery state.

revoke all on public.yufa_push_subscriptions from anon;
revoke all on public.yufa_push_delivery_ledger from anon, authenticated;
grant select, insert, update, delete on public.yufa_push_subscriptions to authenticated;
