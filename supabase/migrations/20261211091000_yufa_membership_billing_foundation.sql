-- Additive membership billing foundation. No finance records or existing account data are modified.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

create table if not exists public.yufa_membership_packages (
  code text primary key check (code in ('monthly','annual','lifetime')),
  display_name text not null,
  price_idr bigint not null check (price_idr > 0),
  duration_months integer,
  is_active boolean not null default true,
  sort_order smallint not null default 0,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id),
  constraint yufa_membership_package_duration check (
    (code = 'monthly' and duration_months = 1) or
    (code = 'annual' and duration_months = 12) or
    (code = 'lifetime' and duration_months is null)
  )
);

insert into public.yufa_membership_packages(code,display_name,price_idr,duration_months,is_active,sort_order)
values ('monthly','Monthly',19900,1,true,1),('annual','Annual',119000,12,true,2),('lifetime','Lifetime',199000,null,true,3)
on conflict (code) do nothing;

create table if not exists public.yufa_membership_orders (
  id uuid primary key default gen_random_uuid(),
  order_code text not null unique,
  user_id uuid not null references auth.users(id) on delete restrict,
  package_code text not null references public.yufa_membership_packages(code),
  package_name_snapshot text not null,
  amount_idr_snapshot bigint not null check (amount_idr_snapshot > 0),
  currency text not null default 'IDR' check (currency = 'IDR'),
  duration_months_snapshot integer,
  status text not null default 'pending_payment' check (status in ('unpaid','pending_payment','active','expired','suspended','cancelled','refunded','lifetime')),
  provider text check (provider in ('midtrans','xendit','manual')),
  provider_order_id text,
  checkout_url text,
  expires_at timestamptz,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  metadata jsonb not null default '{}'::jsonb
);
create index if not exists yufa_membership_orders_user_created_idx on public.yufa_membership_orders(user_id,created_at desc);
create index if not exists yufa_membership_orders_status_created_idx on public.yufa_membership_orders(status,created_at desc);
create unique index if not exists yufa_membership_orders_provider_order_uidx on public.yufa_membership_orders(provider,provider_order_id) where provider_order_id is not null;

create table if not exists public.yufa_membership_payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.yufa_membership_orders(id) on delete restrict,
  provider text not null check (provider in ('midtrans','xendit','manual')),
  provider_transaction_id text,
  provider_event_id text,
  amount_idr bigint not null check (amount_idr > 0),
  currency text not null check (currency = 'IDR'),
  status text not null check (status in ('pending','settlement','capture','failed','cancelled','expired','refunded','review')),
  raw_status text,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  metadata jsonb not null default '{}'::jsonb,
  unique(provider,provider_transaction_id)
);

create table if not exists public.yufa_membership_entitlements (
  user_id uuid primary key references auth.users(id) on delete restrict,
  package_code text not null references public.yufa_membership_packages(code),
  status text not null check (status in ('active','expired','suspended','cancelled','refunded','lifetime')),
  starts_at timestamptz not null,
  expires_at timestamptz,
  source_order_id uuid not null references public.yufa_membership_orders(id) on delete restrict,
  updated_at timestamptz not null default now(),
  constraint yufa_entitlement_lifetime_expiry check ((status='lifetime' and package_code='lifetime' and expires_at is null) or (status<>'lifetime' and expires_at is not null))
);

create table if not exists public.yufa_membership_webhook_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null check (provider in ('midtrans','xendit')),
  event_key text not null,
  order_code text,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  result text not null default 'received' check (result in ('received','processed','ignored','rejected','error')),
  payload_digest text,
  detail text,
  unique(provider,event_key)
);

create table if not exists public.yufa_membership_manual_reviews (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.yufa_membership_orders(id) on delete restrict,
  submitted_by uuid not null references auth.users(id) on delete restrict,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  user_note text, admin_note text,
  reviewed_by uuid references auth.users(id), reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.yufa_membership_audit_log (
  id bigint generated always as identity primary key,
  actor_user_id uuid references auth.users(id),
  action text not null, target_type text not null, target_id text not null,
  details jsonb not null default '{}'::jsonb, created_at timestamptz not null default now()
);

alter table public.yufa_membership_packages enable row level security;
alter table public.yufa_membership_orders enable row level security;
alter table public.yufa_membership_payments enable row level security;
alter table public.yufa_membership_entitlements enable row level security;
alter table public.yufa_membership_webhook_events enable row level security;
alter table public.yufa_membership_manual_reviews enable row level security;
alter table public.yufa_membership_audit_log enable row level security;

drop policy if exists yufa_membership_packages_read_active on public.yufa_membership_packages;
create policy yufa_membership_packages_read_active on public.yufa_membership_packages for select to authenticated using (is_active);
drop policy if exists yufa_membership_orders_read_own on public.yufa_membership_orders;
create policy yufa_membership_orders_read_own on public.yufa_membership_orders for select to authenticated using (user_id=(select auth.uid()));
drop policy if exists yufa_membership_entitlements_read_own on public.yufa_membership_entitlements;
create policy yufa_membership_entitlements_read_own on public.yufa_membership_entitlements for select to authenticated using (user_id=(select auth.uid()));
drop policy if exists yufa_membership_payments_read_own on public.yufa_membership_payments;
create policy yufa_membership_payments_read_own on public.yufa_membership_payments for select to authenticated using (exists(select 1 from public.yufa_membership_orders o where o.id=order_id and o.user_id=(select auth.uid())));
drop policy if exists yufa_membership_manual_reviews_read_own on public.yufa_membership_manual_reviews;
create policy yufa_membership_manual_reviews_read_own on public.yufa_membership_manual_reviews for select to authenticated using (submitted_by=(select auth.uid()));

revoke all on public.yufa_membership_packages,public.yufa_membership_orders,public.yufa_membership_payments,public.yufa_membership_entitlements,public.yufa_membership_webhook_events,public.yufa_membership_manual_reviews,public.yufa_membership_audit_log from anon,authenticated;
grant select on public.yufa_membership_packages,public.yufa_membership_orders,public.yufa_membership_payments,public.yufa_membership_entitlements,public.yufa_membership_manual_reviews to authenticated;

create or replace function private.yufa_membership_is_owner_admin() returns boolean
language sql stable security definer set search_path = '' as $function$
select auth.uid()='051f713f-feed-4ec7-904c-b0d76bc5fcaf'::uuid and exists(select 1 from auth.users u where u.id=auth.uid() and lower(u.email)='yusrulfalahh@gmail.com' and u.email_confirmed_at is not null);
$function$;
revoke all on function private.yufa_membership_is_owner_admin() from public,anon,authenticated;
grant execute on function private.yufa_membership_is_owner_admin() to authenticated;

create or replace function public.yufa_membership_catalog() returns jsonb
language sql stable security invoker set search_path = '' as $function$
with active as (select code,display_name,price_idr,duration_months,sort_order from public.yufa_membership_packages where is_active)
select jsonb_build_object(
 'packages',coalesce((select jsonb_agg(jsonb_build_object('code',code,'name',display_name,'price_idr',price_idr,'duration_months',duration_months) order by sort_order) from active),'[]'::jsonb),
 'comparisons',jsonb_build_object(
  'annual_saving_idr',case when (select count(*) from active where code in ('monthly','annual'))=2 then (select price_idr*12 from active where code='monthly')-(select price_idr from active where code='annual') else null end,
  'lifetime_extra_vs_annual_idr',case when (select count(*) from active where code in ('annual','lifetime'))=2 then (select price_idr from active where code='lifetime')-(select price_idr from active where code='annual') else null end,
  'two_annual_saving_vs_lifetime_idr',case when (select count(*) from active where code in ('annual','lifetime'))=2 then (select price_idr*2 from active where code='annual')-(select price_idr from active where code='lifetime') else null end
 )
);
$function$;
revoke all on function public.yufa_membership_catalog() from public,anon;
grant execute on function public.yufa_membership_catalog() to authenticated;

create or replace function public.yufa_membership_create_order(p_package_code text) returns jsonb
language plpgsql security definer set search_path = '' as $function$
declare v_user uuid:=auth.uid(); v_package public.yufa_membership_packages%rowtype; v_order public.yufa_membership_orders%rowtype; v_code text;
begin
 if v_user is null then raise exception 'Authentication required' using errcode='42501'; end if;
 select * into v_package from public.yufa_membership_packages where code=p_package_code and is_active for share;
 if not found then raise exception 'Package unavailable' using errcode='22023'; end if;
 if exists(select 1 from public.yufa_membership_entitlements e where e.user_id=v_user and (e.status='lifetime' or (e.status='active' and e.expires_at>now()))) then raise exception 'Active entitlement already exists' using errcode='23505'; end if;
 v_code:='YF-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,20));
 insert into public.yufa_membership_orders(order_code,user_id,package_code,package_name_snapshot,amount_idr_snapshot,currency,duration_months_snapshot,status,expires_at)
 values(v_code,v_user,v_package.code,v_package.display_name,v_package.price_idr,'IDR',v_package.duration_months,'pending_payment',now()+interval '30 minutes') returning * into v_order;
 insert into public.yufa_membership_audit_log(actor_user_id,action,target_type,target_id,details) values(v_user,'order.created','membership_order',v_order.id::text,jsonb_build_object('package',v_package.code,'amount_idr',v_package.price_idr));
 return jsonb_build_object('id',v_order.id,'order_code',v_order.order_code,'package_code',v_order.package_code,'amount_idr',v_order.amount_idr_snapshot,'currency',v_order.currency,'status',v_order.status,'expires_at',v_order.expires_at);
end;
$function$;
revoke all on function public.yufa_membership_create_order(text) from public,anon;
grant execute on function public.yufa_membership_create_order(text) to authenticated;

create or replace function public.yufa_membership_admin_set_package(p_code text,p_price_idr bigint,p_is_active boolean) returns void
language plpgsql security definer set search_path = '' as $function$
begin
 if not private.yufa_membership_is_owner_admin() then raise exception 'Admin access denied' using errcode='42501'; end if;
 if p_price_idr<=0 then raise exception 'Price must be positive' using errcode='22023'; end if;
 update public.yufa_membership_packages set price_idr=p_price_idr,is_active=p_is_active,updated_at=now(),updated_by=auth.uid() where code=p_code;
 if not found then raise exception 'Unknown package' using errcode='P0002'; end if;
 insert into public.yufa_membership_audit_log(actor_user_id,action,target_type,target_id,details) values(auth.uid(),'package.updated','membership_package',p_code,jsonb_build_object('price_idr',p_price_idr,'is_active',p_is_active));
end;
$function$;
revoke all on function public.yufa_membership_admin_set_package(text,bigint,boolean) from public,anon;
grant execute on function public.yufa_membership_admin_set_package(text,bigint,boolean) to authenticated;

create or replace function public.yufa_membership_is_active() returns boolean
language sql stable security definer set search_path = '' as $function$
select exists(select 1 from public.yufa_membership_entitlements e where e.user_id=auth.uid() and (e.status='lifetime' or (e.status='active' and e.expires_at>now())));
$function$;
revoke all on function public.yufa_membership_is_active() from public,anon;
grant execute on function public.yufa_membership_is_active() to authenticated;

comment on table public.yufa_membership_orders is 'Immutable package name, price, currency and duration snapshot for each checkout order.';
comment on table public.yufa_membership_entitlements is 'Server-managed paid access; Lifetime entitlement has no expiry timestamp.';