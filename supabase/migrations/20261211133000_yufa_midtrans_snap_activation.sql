-- Midtrans Snap checkout and verified membership activation.
-- Additive only: no legacy finance records, credentials, or existing entitlements are rewritten.

alter table public.yufa_membership_orders
  add column if not exists client_request_key uuid,
  add column if not exists failure_reason text,
  add column if not exists verified_at timestamptz;

create unique index if not exists yufa_membership_orders_user_request_uidx
  on public.yufa_membership_orders(user_id, client_request_key)
  where client_request_key is not null;

alter table public.yufa_membership_orders
  drop constraint if exists yufa_membership_orders_status_check;
alter table public.yufa_membership_orders
  add constraint yufa_membership_orders_status_check
  check (status in ('unpaid','pending_payment','active','expired','suspended','cancelled','refunded','lifetime','failed'));

alter table public.yufa_membership_payments
  add column if not exists payment_type text,
  add column if not exists verified_at timestamptz;

create unique index if not exists yufa_membership_payments_provider_event_uidx
  on public.yufa_membership_payments(provider, provider_event_id)
  where provider_event_id is not null;

grant usage on schema private to service_role;

-- Idempotent order creation. The client sends a package code and a random request key;
-- amount and duration are always read and snapshotted from the server-owned catalog.
create or replace function public.yufa_membership_create_order_v2(
  p_user_id uuid,
  p_package_code text,
  p_request_key uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user uuid := p_user_id;
  v_package public.yufa_membership_packages%rowtype;
  v_order public.yufa_membership_orders%rowtype;
begin
  if p_user_id is null then
    raise exception 'Authenticated user ID required' using errcode = '22023';
  end if;
  if p_request_key is null then
    raise exception 'Idempotency key required' using errcode = '22023';
  end if;

  select * into v_order
  from public.yufa_membership_orders
  where user_id = v_user and client_request_key = p_request_key
  for update;

  if found then
    if v_order.package_code <> p_package_code then
      raise exception 'Idempotency key was already used for another package' using errcode = '22023';
    end if;
    return jsonb_build_object(
      'id',v_order.id,'order_code',v_order.order_code,'package_code',v_order.package_code,
      'package_name',v_order.package_name_snapshot,'amount_idr',v_order.amount_idr_snapshot,
      'currency',v_order.currency,'duration_months',v_order.duration_months_snapshot,
      'status',v_order.status,'expires_at',v_order.expires_at,
      'checkout_url',v_order.checkout_url
    );
  end if;

  select * into v_package
  from public.yufa_membership_packages
  where code = p_package_code and is_active
  for share;

  if not found then
    raise exception 'Package unavailable' using errcode = '22023';
  end if;

  if exists (
    select 1 from public.yufa_membership_entitlements e
    where e.user_id = v_user and e.status = 'lifetime'
  ) then
    raise exception 'Lifetime entitlement already exists' using errcode = '23505';
  end if;

  insert into public.yufa_membership_orders(
    order_code,user_id,package_code,package_name_snapshot,amount_idr_snapshot,
    currency,duration_months_snapshot,status,expires_at,client_request_key
  )
  values(
    'YF-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,20)),
    v_user,v_package.code,v_package.display_name,v_package.price_idr,
    'IDR',v_package.duration_months,'pending_payment',now()+interval '30 minutes',p_request_key
  )
  returning * into v_order;

  insert into public.yufa_membership_audit_log(actor_user_id,action,target_type,target_id,details)
  values(v_user,'order.created','membership_order',v_order.id::text,
    jsonb_build_object('package',v_package.code,'amount_idr',v_package.price_idr,'provider','midtrans'));

  return jsonb_build_object(
    'id',v_order.id,'order_code',v_order.order_code,'package_code',v_order.package_code,
    'package_name',v_order.package_name_snapshot,'amount_idr',v_order.amount_idr_snapshot,
    'currency',v_order.currency,'duration_months',v_order.duration_months_snapshot,
    'status',v_order.status,'expires_at',v_order.expires_at,'checkout_url',v_order.checkout_url
  );
end;
$function$;

revoke all on function public.yufa_membership_create_order_v2(uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.yufa_membership_create_order_v2(uuid,text,uuid) to service_role;

-- Retire the earlier authenticated order-creation RPC. The Worker is now the only
-- public order-creation entrypoint and supplies a user ID only after Supabase Auth verification.
revoke all on function public.yufa_membership_create_order(text) from public,anon,authenticated;

-- These mutation RPCs are service-role only. A browser JWT must never be able to call them.
create or replace function public.yufa_membership_attach_midtrans_checkout(
  p_order_code text,
  p_redirect_url text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_order public.yufa_membership_orders%rowtype;
begin
  if coalesce(p_redirect_url,'') !~ '^https://app\\.(sandbox\\.)?midtrans\\.com/snap/v2/vtweb/[A-Za-z0-9._~-]+$' then
    raise exception 'Untrusted Midtrans checkout URL' using errcode = '22023';
  end if;

  select * into v_order
  from public.yufa_membership_orders
  where order_code = p_order_code
  for update;

  if not found then raise exception 'Order not found' using errcode = 'P0002'; end if;
  if v_order.status <> 'pending_payment' then
    if v_order.provider = 'midtrans' and v_order.checkout_url = p_redirect_url then
      return jsonb_build_object('ok',true,'already_attached',true);
    end if;
    raise exception 'Order is not awaiting checkout' using errcode = '55000';
  end if;

  update public.yufa_membership_orders
  set provider = 'midtrans', provider_order_id = order_code,
      checkout_url = p_redirect_url, updated_at = now()
  where id = v_order.id;

  insert into public.yufa_membership_payments(
    order_id,provider,provider_event_id,amount_idr,currency,status,raw_status,metadata
  )
  values(
    v_order.id,'midtrans','snap:' || v_order.order_code,
    v_order.amount_idr_snapshot,v_order.currency,'pending','checkout_created',
    jsonb_build_object('source','snap_create')
  )
  on conflict (provider,provider_event_id) where provider_event_id is not null
  do nothing;

  insert into public.yufa_membership_audit_log(actor_user_id,action,target_type,target_id,details)
  values(v_order.user_id,'checkout.created','membership_order',v_order.id::text,
    jsonb_build_object('provider','midtrans','redirect_host',split_part(split_part(p_redirect_url,'/',3),':',1)));

  return jsonb_build_object('ok',true,'order_code',v_order.order_code);
end;
$function$;
revoke all on function public.yufa_membership_attach_midtrans_checkout(text,text) from public,anon,authenticated;
grant execute on function public.yufa_membership_attach_midtrans_checkout(text,text) to service_role;

create or replace function public.yufa_membership_fail_midtrans_checkout(
  p_order_code text,
  p_reason text
) returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare v_order public.yufa_membership_orders%rowtype;
begin
  select * into v_order from public.yufa_membership_orders where order_code=p_order_code for update;
  if not found then return; end if;
  if v_order.status <> 'pending_payment' or v_order.paid_at is not null then return; end if;
  update public.yufa_membership_orders
  set status='failed',failure_reason=left(coalesce(p_reason,'checkout_unavailable'),120),updated_at=now()
  where id=v_order.id;
  insert into public.yufa_membership_audit_log(actor_user_id,action,target_type,target_id,details)
  values(null,'checkout.failed','membership_order',v_order.id::text,
    jsonb_build_object('provider','midtrans','reason',left(coalesce(p_reason,'checkout_unavailable'),120)));
end;
$function$;
revoke all on function public.yufa_membership_fail_midtrans_checkout(text,text) from public,anon,authenticated;
grant execute on function public.yufa_membership_fail_midtrans_checkout(text,text) to service_role;

create or replace function public.yufa_membership_process_midtrans_event(
  p_event_key text,
  p_order_code text,
  p_transaction_id text,
  p_amount_idr bigint,
  p_currency text,
  p_transaction_status text,
  p_fraud_status text,
  p_status_code text,
  p_payment_type text,
  p_transaction_time timestamptz,
  p_signature_verified boolean,
  p_status_api_verified boolean,
  p_payload_digest text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_order public.yufa_membership_orders%rowtype;
  v_entitlement public.yufa_membership_entitlements%rowtype;
  v_event_id uuid;
  v_existing_order_id uuid;
  v_event_key text := left(coalesce(nullif(p_event_key,''),'midtrans:unknown'),240);
  v_status text := lower(coalesce(p_transaction_status,''));
  v_fraud text := lower(coalesce(p_fraud_status,''));
  v_payment_status text;
  v_order_status text;
  v_start timestamptz;
  v_expiry timestamptz;
begin
  if p_signature_verified is distinct from true or p_status_api_verified is distinct from true then
    raise exception 'Midtrans verification required' using errcode='42501';
  end if;
  if coalesce(p_order_code,'') = '' or coalesce(p_transaction_id,'') = '' then
    raise exception 'Incomplete verified Midtrans transaction' using errcode='22023';
  end if;

  insert into public.yufa_membership_webhook_events(
    provider,event_key,order_code,result,payload_digest,detail
  )
  values('midtrans',v_event_key,p_order_code,'received',p_payload_digest,'signature_and_status_verified')
  on conflict (provider,event_key) do nothing
  returning id into v_event_id;

  if v_event_id is null then
    return jsonb_build_object('ok',true,'duplicate',true,'result','already_processed');
  end if;

  select * into v_order
  from public.yufa_membership_orders
  where order_code=p_order_code
  for update;

  if not found then
    update public.yufa_membership_webhook_events
    set result='rejected',detail='unknown_order',processed_at=now()
    where id=v_event_id;
    return jsonb_build_object('ok',false,'result','unknown_order','manual_review',true);
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_order.user_id::text,0));
  select * into v_order from public.yufa_membership_orders where id=v_order.id for update;

  if p_amount_idr is distinct from v_order.amount_idr_snapshot or upper(coalesce(p_currency,'')) <> v_order.currency then
    update public.yufa_membership_webhook_events
    set result='rejected',detail='amount_or_currency_mismatch',processed_at=now()
    where id=v_event_id;
    insert into public.yufa_membership_manual_reviews(order_id,submitted_by,status,user_note,admin_note)
    values(v_order.id,v_order.user_id,'pending','Transaksi Midtrans memerlukan pemeriksaan.','Nominal atau mata uang tidak cocok dengan snapshot pesanan.');
    insert into public.yufa_membership_audit_log(actor_user_id,action,target_type,target_id,details)
    values(null,'payment.review_required','membership_order',v_order.id::text,jsonb_build_object('reason','amount_or_currency_mismatch'));
    return jsonb_build_object('ok',false,'result','manual_review','reason','amount_or_currency_mismatch');
  end if;

  if v_order.provider not in ('midtrans') or (v_order.provider_order_id is not null and v_order.provider_order_id <> p_order_code) then
    update public.yufa_membership_webhook_events
    set result='rejected',detail='provider_order_mismatch',processed_at=now()
    where id=v_event_id;
    insert into public.yufa_membership_manual_reviews(order_id,submitted_by,status,user_note,admin_note)
    values(v_order.id,v_order.user_id,'pending','Transaksi Midtrans memerlukan pemeriksaan.','Provider atau order ID tidak cocok.');
    return jsonb_build_object('ok',false,'result','manual_review','reason','provider_order_mismatch');
  end if;

  if exists(
    select 1 from public.yufa_membership_payments p
    where p.provider='midtrans' and p.provider_transaction_id=p_transaction_id and p.order_id<>v_order.id
  ) then
    update public.yufa_membership_webhook_events
    set result='rejected',detail='transaction_id_reused',processed_at=now()
    where id=v_event_id;
    insert into public.yufa_membership_manual_reviews(order_id,submitted_by,status,user_note,admin_note)
    values(v_order.id,v_order.user_id,'pending','Transaksi Midtrans memerlukan pemeriksaan.','Transaction ID sudah terhubung ke pesanan lain.');
    return jsonb_build_object('ok',false,'result','manual_review','reason','transaction_id_reused');
  end if;

  -- A late pending/deny/cancel/expire notification must not downgrade a paid order.
  if v_order.status in ('active','lifetime') and v_order.paid_at is not null and v_status not in ('refund','chargeback','partial_refund') then
    update public.yufa_membership_webhook_events
    set result='ignored',detail='order_already_paid',processed_at=now()
    where id=v_event_id;
    return jsonb_build_object('ok',true,'result','already_paid');
  end if;

  if p_status_code='200' and v_fraud='accept' and v_status in ('settlement','capture') then
    if v_status='settlement' then v_payment_status := 'settlement'; else v_payment_status := 'capture'; end if;

    select * into v_entitlement
    from public.yufa_membership_entitlements
    where user_id=v_order.user_id
    for update;

    if found and v_entitlement.status='lifetime' and v_entitlement.source_order_id<>v_order.id then
      update public.yufa_membership_webhook_events
      set result='rejected',detail='lifetime_already_active',processed_at=now()
      where id=v_event_id;
      insert into public.yufa_membership_manual_reviews(order_id,submitted_by,status,user_note,admin_note)
      values(v_order.id,v_order.user_id,'pending','Pembayaran memerlukan pemeriksaan manual.','Akun sudah memiliki entitlement Lifetime aktif.');
      return jsonb_build_object('ok',false,'result','manual_review','reason','lifetime_already_active');
    end if;

    insert into public.yufa_membership_payments(
      order_id,provider,provider_transaction_id,provider_event_id,amount_idr,currency,
      status,raw_status,payment_type,paid_at,verified_at,metadata
    )
    values(
      v_order.id,'midtrans',p_transaction_id,v_event_key,p_amount_idr,v_order.currency,
      v_payment_status,v_status,left(coalesce(p_payment_type,''),80),
      coalesce(p_transaction_time,now()),now(),
      jsonb_build_object('fraud_status',v_fraud,'status_code',p_status_code,'verified_by','midtrans_status_api')
    )
    on conflict (provider,provider_transaction_id) do update
    set provider_event_id=excluded.provider_event_id,status=excluded.status,
        raw_status=excluded.raw_status,payment_type=excluded.payment_type,
        paid_at=excluded.paid_at,verified_at=now(),metadata=excluded.metadata
    where public.yufa_membership_payments.order_id=excluded.order_id;

    if v_order.package_code='lifetime' then
      update public.yufa_membership_orders
      set status='lifetime',paid_at=coalesce(p_transaction_time,now()),verified_at=now(),updated_at=now(),failure_reason=null
      where id=v_order.id;
      insert into public.yufa_membership_entitlements(
        user_id,package_code,status,starts_at,expires_at,source_order_id,updated_at
      ) values(v_order.user_id,'lifetime','lifetime',coalesce(p_transaction_time,now()),null,v_order.id,now())
      on conflict (user_id) do update
      set package_code='lifetime',status='lifetime',starts_at=excluded.starts_at,
          expires_at=null,source_order_id=excluded.source_order_id,updated_at=now();
    else
      if v_order.duration_months_snapshot not in (1,12) then
        update public.yufa_membership_webhook_events
        set result='rejected',detail='invalid_duration_snapshot',processed_at=now()
        where id=v_event_id;
        insert into public.yufa_membership_manual_reviews(order_id,submitted_by,status,user_note,admin_note)
        values(v_order.id,v_order.user_id,'pending','Pembayaran memerlukan pemeriksaan manual.','Durasi paket pada snapshot tidak valid.');
        return jsonb_build_object('ok',false,'result','manual_review','reason','invalid_duration_snapshot');
      end if;

      v_start := coalesce(p_transaction_time,now());
      if found and v_entitlement.status='active' and v_entitlement.expires_at>now() then
        v_start := greatest(v_entitlement.expires_at,v_start);
      end if;
      v_expiry := v_start + make_interval(months => v_order.duration_months_snapshot);

      update public.yufa_membership_orders
      set status='active',paid_at=coalesce(p_transaction_time,now()),verified_at=now(),updated_at=now(),failure_reason=null
      where id=v_order.id;
      insert into public.yufa_membership_entitlements(
        user_id,package_code,status,starts_at,expires_at,source_order_id,updated_at
      ) values(v_order.user_id,v_order.package_code,'active',v_start,v_expiry,v_order.id,now())
      on conflict (user_id) do update
      set package_code=excluded.package_code,status='active',
          starts_at=excluded.starts_at,expires_at=excluded.expires_at,
          source_order_id=excluded.source_order_id,updated_at=now();
    end if;

    insert into public.yufa_membership_audit_log(actor_user_id,action,target_type,target_id,details)
    values(null,'membership.activated','membership_order',v_order.id::text,
      jsonb_build_object('user_id',v_order.user_id,'package',v_order.package_code,'transaction_id',p_transaction_id,'provider','midtrans'));
    update public.yufa_membership_webhook_events
    set result='processed',detail='verified_payment_activated',processed_at=now()
    where id=v_event_id;
    return jsonb_build_object('ok',true,'result','activated','package_code',v_order.package_code);
  end if;

  if v_status='refund' or v_status='chargeback' then
    update public.yufa_membership_payments
    set status='refunded',raw_status=v_status,verified_at=now(),
        metadata=jsonb_build_object('status_code',p_status_code,'payment_type',p_payment_type)
    where provider='midtrans' and provider_transaction_id=p_transaction_id and order_id=v_order.id;
    update public.yufa_membership_orders
    set status='refunded',updated_at=now(),failure_reason=v_status
    where id=v_order.id;
    update public.yufa_membership_entitlements
    set status='refunded',updated_at=now()
    where user_id=v_order.user_id and source_order_id=v_order.id;
    update public.yufa_membership_webhook_events
    set result='processed',detail='verified_refund_or_chargeback',processed_at=now()
    where id=v_event_id;
    insert into public.yufa_membership_audit_log(actor_user_id,action,target_type,target_id,details)
    values(null,'membership.refunded','membership_order',v_order.id::text,jsonb_build_object('status',v_status));
    return jsonb_build_object('ok',true,'result','refunded');
  end if;

  if v_status='partial_refund' or (v_status in ('settlement','capture') and v_fraud<>'accept') then
    v_payment_status := 'review';
    v_order_status := case when v_order.paid_at is not null then v_order.status else 'pending_payment' end;
    insert into public.yufa_membership_manual_reviews(order_id,submitted_by,status,user_note,admin_note)
    values(v_order.id,v_order.user_id,'pending','Transaksi memerlukan pemeriksaan manual.',
      case when v_status in ('settlement','capture') then 'Fraud status bukan accept.' else 'Status pembayaran partial refund.' end);
  elsif v_status='pending' then
    v_payment_status := 'pending'; v_order_status := 'pending_payment';
  elsif v_status='cancel' then
    v_payment_status := 'cancelled'; v_order_status := 'cancelled';
  elsif v_status='expire' then
    v_payment_status := 'expired'; v_order_status := 'expired';
  elsif v_status in ('deny','failure') then
    v_payment_status := 'failed'; v_order_status := 'failed';
  else
    v_payment_status := 'review'; v_order_status := 'pending_payment';
    insert into public.yufa_membership_manual_reviews(order_id,submitted_by,status,user_note,admin_note)
    values(v_order.id,v_order.user_id,'pending','Status pembayaran memerlukan pemeriksaan manual.',
      left('Status Midtrans tidak dikenali: '||v_status,200));
  end if;

  insert into public.yufa_membership_payments(
    order_id,provider,provider_transaction_id,provider_event_id,amount_idr,currency,
    status,raw_status,payment_type,verified_at,metadata
  ) values(
    v_order.id,'midtrans',p_transaction_id,v_event_key,p_amount_idr,v_order.currency,
    v_payment_status,v_status,left(coalesce(p_payment_type,''),80),now(),
    jsonb_build_object('fraud_status',v_fraud,'status_code',p_status_code)
  )
  on conflict (provider,provider_transaction_id) do update
  set provider_event_id=excluded.provider_event_id,status=excluded.status,
      raw_status=excluded.raw_status,payment_type=excluded.payment_type,
      verified_at=now(),metadata=excluded.metadata
  where public.yufa_membership_payments.order_id=excluded.order_id;

  update public.yufa_membership_orders
  set status=v_order_status,updated_at=now(),
      failure_reason=case when v_order_status in ('failed','cancelled','expired') then v_status else null end
  where id=v_order.id;

  update public.yufa_membership_webhook_events
  set result=case when v_payment_status='review' then 'rejected' else 'processed' end,
      detail='verified_non_success_status',processed_at=now()
  where id=v_event_id;

  insert into public.yufa_membership_audit_log(actor_user_id,action,target_type,target_id,details)
  values(null,case when v_payment_status='review' then 'payment.review_required' else 'payment.status_updated' end,
    'membership_order',v_order.id::text,jsonb_build_object('status',v_status,'fraud_status',v_fraud));
  return jsonb_build_object('ok',true,'result',v_payment_status,'order_status',v_order_status);
end;
$function$;

revoke all on function public.yufa_membership_process_midtrans_event(
  text,text,text,bigint,text,text,text,text,text,timestamptz,boolean,boolean,text
) from public,anon,authenticated;
grant execute on function public.yufa_membership_process_midtrans_event(
  text,text,text,bigint,text,text,text,text,text,timestamptz,boolean,boolean,text
) to service_role;

-- Owner-only exception queue. No browser can mutate payment or entitlement state through this RPC.
create or replace function public.yufa_membership_admin_review_queue()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
begin
  if not private.yufa_membership_is_owner_admin() then
    raise exception 'Admin access denied' using errcode='42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'review_id',r.id,'order_id',o.id,'order_code',o.order_code,
      'user_id',o.user_id,'package_code',o.package_code,
      'package_name',o.package_name_snapshot,'amount_idr',o.amount_idr_snapshot,
      'order_status',o.status,'review_status',r.status,'user_note',r.user_note,
      'admin_note',r.admin_note,'created_at',r.created_at,
      'email',u.email
    ) order by r.created_at desc)
    from public.yufa_membership_manual_reviews r
    join public.yufa_membership_orders o on o.id=r.order_id
    join auth.users u on u.id=o.user_id
    where r.status='pending'
  ),'[]'::jsonb);
end;
$function$;
revoke all on function public.yufa_membership_admin_review_queue() from public,anon;
grant execute on function public.yufa_membership_admin_review_queue() to authenticated;

comment on column public.yufa_membership_orders.client_request_key is 'Client-generated idempotency key scoped to the owning user; amount always comes from the database catalog.';
comment on function public.yufa_membership_process_midtrans_event(text,text,text,bigint,text,text,text,text,text,timestamptz,boolean,boolean,text) is 'Service-role-only atomic Midtrans verification and entitlement activation. Both signature and Get Status API checks must be true.';
