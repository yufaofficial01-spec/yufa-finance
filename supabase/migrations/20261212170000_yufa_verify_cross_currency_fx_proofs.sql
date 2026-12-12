-- Verify every newly introduced cross-currency snapshot against a server-issued FX rate proof.
-- This is an additive write-boundary guard. Existing financial history is never rewritten.
-- Required secret provisioning:
--   Cloudflare Worker secret: YUFA_FX_HMAC_SECRET
--   Supabase Vault secret name: yufa_fx_snapshot_hmac_v1
-- Both values must be identical. Without the Vault secret, new cross-currency snapshots fail closed.

create or replace function private.yufa_fx_rate_proof_valid(
  p_base text,
  p_quote text,
  p_rate text,
  p_signature text,
  p_updated_at text,
  p_provider text
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_secret text;
  v_rate numeric;
  v_canonical_rate text;
  v_message text;
  v_expected_signature text;
  v_updated_at timestamptz;
begin
  if p_base is null or p_base !~ '^[A-Z]{3}$'
     or p_quote is null or p_quote !~ '^[A-Z]{3}$'
     or p_rate is null or pg_catalog.length(p_rate) > 64
     or p_rate !~ '^[0-9]+([.][0-9]+)?$'
     or p_signature is null or p_signature !~ '^[a-fA-F0-9]{64}$'
     or p_updated_at is null
     or p_updated_at !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}[.][0-9]{3}Z$'
     or p_provider is distinct from 'Rates By Exchange Rate API' then
    return false;
  end if;

  v_rate := p_rate::numeric;
  if v_rate <= 0 or v_rate >= 1000000000 then
    return false;
  end if;

  v_updated_at := p_updated_at::timestamptz;
  if v_updated_at > pg_catalog.now() + interval '5 minutes'
     or v_updated_at < pg_catalog.now() - interval '24 hours' then
    return false;
  end if;

  select s.decrypted_secret
    into v_secret
    from vault.decrypted_secrets as s
   where s.name = 'yufa_fx_snapshot_hmac_v1'
   order by s.updated_at desc
   limit 1;

  if v_secret is null or pg_catalog.length(v_secret) < 24 then
    return false;
  end if;

  v_canonical_rate := pg_catalog.round(v_rate, 12)::text;
  if pg_catalog.strpos(v_canonical_rate, '.') > 0 then
    v_canonical_rate := pg_catalog.regexp_replace(v_canonical_rate, '0+$', '');
    v_canonical_rate := pg_catalog.regexp_replace(v_canonical_rate, '[.]$', '');
  end if;

  v_message := 'yufa-fx-proof-v1|' || p_base || '|' || p_quote || '|' ||
    v_canonical_rate || '|' || p_updated_at || '|' || p_provider;
  v_expected_signature := pg_catalog.encode(
    extensions.hmac(
      pg_catalog.convert_to(v_message, 'UTF8'),
      pg_catalog.convert_to(v_secret, 'UTF8'),
      'sha256'
    ),
    'hex'
  );

  return pg_catalog.lower(v_expected_signature) = pg_catalog.lower(p_signature);
exception
  when others then
    return false;
end;
$function$;

create or replace function private.yufa_fx_snapshot_valid(p_snapshot jsonb)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_from text;
  v_to text;
  v_status text;
  v_original_amount numeric;
  v_conversion_amount numeric;
  v_exchange_rate numeric;
  v_source_rate numeric;
  v_target_rate numeric;
  v_expected_rate numeric;
  v_expected_amount numeric;
  v_source_digits integer;
  v_target_digits integer;
  v_proof jsonb;
  v_base text;
  v_updated_at text;
  v_provider text;
begin
  if pg_catalog.jsonb_typeof(p_snapshot) <> 'object' then
    return false;
  end if;

  v_from := p_snapshot ->> 'originalCurrency';
  v_to := p_snapshot ->> 'conversionCurrency';
  v_status := p_snapshot ->> 'rateStatus';

  if v_from is null or v_from !~ '^[A-Z]{3}$'
     or v_to is null or v_to !~ '^[A-Z]{3}$'
     or coalesce(p_snapshot ->> 'roundingMode', '') <> 'HALF_UP'
     or coalesce(p_snapshot #>> '{precision,originalFractionDigits}', '') !~ '^[0-4]$'
     or coalesce(p_snapshot #>> '{precision,conversionFractionDigits}', '') !~ '^[0-4]$'
     or coalesce(p_snapshot ->> 'originalAmount', '') !~ '^[0-9]+([.][0-9]+)?$'
     or coalesce(p_snapshot ->> 'conversionAmount', '') !~ '^[0-9]+([.][0-9]+)?$'
     or coalesce(p_snapshot ->> 'exchangeRate', '') !~ '^[0-9]+([.][0-9]+)?$' then
    return false;
  end if;

  v_original_amount := (p_snapshot ->> 'originalAmount')::numeric;
  v_conversion_amount := (p_snapshot ->> 'conversionAmount')::numeric;
  v_exchange_rate := (p_snapshot ->> 'exchangeRate')::numeric;
  v_source_digits := (p_snapshot #>> '{precision,originalFractionDigits}')::integer;
  v_target_digits := (p_snapshot #>> '{precision,conversionFractionDigits}')::integer;

  if v_original_amount <= 0 or v_conversion_amount <= 0
     or v_exchange_rate <= 0
     or v_original_amount > 1000000000000000
     or v_conversion_amount > 1000000000000000
     or pg_catalog.round(v_original_amount, v_source_digits) <> v_original_amount then
    return false;
  end if;

  -- Same-currency snapshots are deterministic identity conversions and need no provider proof.
  if v_from = v_to then
    return v_exchange_rate = 1
       and v_original_amount = v_conversion_amount
       and v_status = 'identity'
       and p_snapshot -> 'rateProof' is null;
  end if;

  if v_status not in ('fresh', 'cache') then
    return false;
  end if;

  v_proof := p_snapshot -> 'rateProof';
  if pg_catalog.jsonb_typeof(v_proof) <> 'object'
     or coalesce(v_proof ->> 'version', '') <> '1'
     or coalesce(v_proof ->> 'baseCurrency', '') !~ '^[A-Z]{3}$'
     or v_proof ->> 'sourceCurrency' is distinct from v_from
     or v_proof ->> 'targetCurrency' is distinct from v_to
     or v_proof ->> 'sourceRate' is null
     or v_proof ->> 'targetRate' is null
     or v_proof ->> 'sourceSignature' is null
     or v_proof ->> 'targetSignature' is null
     or v_proof ->> 'updatedAt' is distinct from p_snapshot ->> 'rateTimestamp'
     or v_proof ->> 'provider' is distinct from p_snapshot ->> 'rateSource'
     or p_snapshot ->> 'rateBaseCurrency' is distinct from v_proof ->> 'baseCurrency' then
    return false;
  end if;

  v_base := v_proof ->> 'baseCurrency';
  v_updated_at := v_proof ->> 'updatedAt';
  v_provider := v_proof ->> 'provider';

  if coalesce(v_proof ->> 'sourceRate', '') !~ '^[0-9]+([.][0-9]+)?$'
     or coalesce(v_proof ->> 'targetRate', '') !~ '^[0-9]+([.][0-9]+)?$' then
    return false;
  end if;

  v_source_rate := pg_catalog.round((v_proof ->> 'sourceRate')::numeric, 12);
  v_target_rate := pg_catalog.round((v_proof ->> 'targetRate')::numeric, 12);
  if v_source_rate <= 0 or v_target_rate <= 0
     or v_source_rate >= 1000000000 or v_target_rate >= 1000000000 then
    return false;
  end if;

  if not private.yufa_fx_rate_proof_valid(
       v_base, v_from, v_proof ->> 'sourceRate', v_proof ->> 'sourceSignature', v_updated_at, v_provider
     )
     or not private.yufa_fx_rate_proof_valid(
       v_base, v_to, v_proof ->> 'targetRate', v_proof ->> 'targetSignature', v_updated_at, v_provider
     ) then
    return false;
  end if;

  v_expected_rate := v_target_rate / v_source_rate;
  if abs(v_exchange_rate - v_expected_rate) >
     greatest(0.000000000001::numeric, abs(v_expected_rate) * 0.0000000001::numeric) then
    return false;
  end if;

  -- PostgreSQL numeric round() is half-away-from-zero, matching HALF_UP for positive money values.
  v_expected_amount := pg_catalog.round(v_original_amount * v_target_rate / v_source_rate, v_target_digits);
  return v_conversion_amount = v_expected_amount;
exception
  when others then
    return false;
end;
$function$;

create or replace function private.yufa_fx_snapshot_nodes(p_state jsonb)
returns setof jsonb
language sql
immutable
set search_path = ''
as $function$
  with recursive nodes(value) as (
    select p_state
    where p_state is not null
    union all
    select child.value
    from nodes as n
    cross join lateral (
      select e.value
      from pg_catalog.jsonb_each(
        case when pg_catalog.jsonb_typeof(n.value) = 'object' then n.value else '{}'::jsonb end
      ) as e
      union all
      select a.value
      from pg_catalog.jsonb_array_elements(
        case when pg_catalog.jsonb_typeof(n.value) = 'array' then n.value else '[]'::jsonb end
      ) as a
    ) as child
  )
  select n.value
  from nodes as n
  where pg_catalog.jsonb_typeof(n.value) = 'object'
    and n.value ? 'originalCurrency'
    and n.value ? 'conversionCurrency';
$function$;

create or replace function private.yufa_state_fx_snapshots_valid(
  p_state jsonb,
  p_previous_state jsonb default '{}'::jsonb
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_snapshot jsonb;
  v_tx jsonb;
  v_old_tx jsonb;
  v_source_currency text;
  v_destination_currency text;
  v_original_amount numeric;
  v_conversion_amount numeric;
begin
  -- Validate all newly introduced or modified snapshot-shaped objects, including incomplete ones.
  for v_snapshot in
    select current_snapshot.value
    from private.yufa_fx_snapshot_nodes(p_state) as current_snapshot(value)
  loop
    if not exists (
      select 1
      from private.yufa_fx_snapshot_nodes(coalesce(p_previous_state, '{}'::jsonb)) as previous_snapshot(value)
      where previous_snapshot.value = v_snapshot
    ) then
      if not private.yufa_fx_snapshot_valid(v_snapshot) then
        return false;
      end if;
    end if;
  end loop;

  -- A cross-currency transfer must carry a matching, signed conversion snapshot.
  -- Existing legacy transfers are grandfathered only when their currency, amounts,
  -- status, and snapshot are unchanged from the previous saved state.
  for v_tx in
    select tx.value
    from pg_catalog.jsonb_array_elements(
      case when pg_catalog.jsonb_typeof(p_state -> 'transactions') = 'array'
        then p_state -> 'transactions' else '[]'::jsonb end
    ) as tx(value)
  loop
    if lower(coalesce(v_tx ->> 'type', '')) <> 'transfer'
       or coalesce((v_tx ->> 'isDeleted')::boolean, false)
       or coalesce((v_tx ->> 'deleted')::boolean, false)
       or coalesce((v_tx ->> 'isCancelled')::boolean, false)
       or coalesce((v_tx ->> 'cancelled')::boolean, false)
       or lower(coalesce(v_tx ->> 'status', 'completed')) in ('pending','cancelled','canceled','void','voided','deleted') then
      continue;
    end if;

    v_source_currency := null;
    v_destination_currency := null;

    select upper(coalesce(wallet.value ->> 'currency', 'IDR'))
      into v_source_currency
      from pg_catalog.jsonb_array_elements(
        case when pg_catalog.jsonb_typeof(p_state -> 'wallets') = 'array'
          then p_state -> 'wallets' else '[]'::jsonb end
      ) as wallet(value)
     where wallet.value ->> 'id' = v_tx ->> 'walletId'
     limit 1;

    select upper(coalesce(wallet.value ->> 'currency', 'IDR'))
      into v_destination_currency
      from pg_catalog.jsonb_array_elements(
        case when pg_catalog.jsonb_typeof(p_state -> 'wallets') = 'array'
          then p_state -> 'wallets' else '[]'::jsonb end
      ) as wallet(value)
     where wallet.value ->> 'id' = v_tx ->> 'toWalletId'
     limit 1;

    if v_source_currency is null or v_destination_currency is null
       or v_source_currency = v_destination_currency then
      continue;
    end if;

    v_old_tx := null;
    select old_tx.value
      into v_old_tx
      from pg_catalog.jsonb_array_elements(
        case when pg_catalog.jsonb_typeof(coalesce(p_previous_state, '{}'::jsonb) -> 'transactions') = 'array'
          then coalesce(p_previous_state, '{}'::jsonb) -> 'transactions' else '[]'::jsonb end
      ) as old_tx(value)
     where old_tx.value ->> 'id' = v_tx ->> 'id'
     limit 1;

    v_snapshot := v_tx -> 'exchangeSnapshot';
    if pg_catalog.jsonb_typeof(v_snapshot) <> 'object' then
      if v_old_tx is not null
         and v_old_tx ->> 'walletId' is not distinct from v_tx ->> 'walletId'
         and v_old_tx ->> 'toWalletId' is not distinct from v_tx ->> 'toWalletId'
         and v_old_tx ->> 'amount' is not distinct from v_tx ->> 'amount'
         and v_old_tx ->> 'destinationAmount' is not distinct from v_tx ->> 'destinationAmount'
         and v_old_tx ->> 'status' is not distinct from v_tx ->> 'status'
         and v_old_tx -> 'exchangeSnapshot' is not distinct from v_snapshot then
        continue;
      end if;
      return false;
    end if;

    if v_snapshot ->> 'originalCurrency' is distinct from v_source_currency
       or v_snapshot ->> 'conversionCurrency' is distinct from v_destination_currency
       or coalesce(v_tx ->> 'amount', '') !~ '^[0-9]+([.][0-9]+)?$'
       or coalesce(v_tx ->> 'destinationAmount', '') !~ '^[0-9]+([.][0-9]+)?$'
       or coalesce(v_snapshot ->> 'originalAmount', '') !~ '^[0-9]+([.][0-9]+)?$'
       or coalesce(v_snapshot ->> 'conversionAmount', '') !~ '^[0-9]+([.][0-9]+)?$' then
      return false;
    end if;

    v_original_amount := (v_tx ->> 'amount')::numeric;
    v_conversion_amount := (v_tx ->> 'destinationAmount')::numeric;
    if (v_snapshot ->> 'originalAmount')::numeric <> v_original_amount
       or (v_snapshot ->> 'conversionAmount')::numeric <> v_conversion_amount then
      return false;
    end if;

    if v_old_tx is null
       or v_old_tx ->> 'walletId' is distinct from v_tx ->> 'walletId'
       or v_old_tx ->> 'toWalletId' is distinct from v_tx ->> 'toWalletId'
       or v_old_tx ->> 'amount' is distinct from v_tx ->> 'amount'
       or v_old_tx ->> 'destinationAmount' is distinct from v_tx ->> 'destinationAmount'
       or v_old_tx ->> 'status' is distinct from v_tx ->> 'status'
       or v_old_tx -> 'exchangeSnapshot' is distinct from v_snapshot then
      if not private.yufa_fx_snapshot_valid(v_snapshot) then
        return false;
      end if;
    end if;
  end loop;

  return true;
exception
  when others then
    return false;
end;
$function$;

create or replace function private.yufa_validate_fx_snapshots_before_save()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_previous_state jsonb := '{}'::jsonb;
begin
  if tg_op = 'UPDATE' then
    v_previous_state := old.state;
  end if;

  if not private.yufa_state_fx_snapshots_valid(new.state, v_previous_state) then
    raise exception 'FX_RATE_PROOF_INVALID' using errcode = '22023';
  end if;
  return new;
end;
$function$;

drop trigger if exists yufa_validate_fx_snapshots_before_save on public.yufa_user_data;
create trigger yufa_validate_fx_snapshots_before_save
before insert or update of state on public.yufa_user_data
for each row execute function private.yufa_validate_fx_snapshots_before_save();

revoke all on function private.yufa_fx_rate_proof_valid(text,text,text,text,text,text) from public, anon, authenticated;
revoke all on function private.yufa_fx_snapshot_valid(jsonb) from public, anon, authenticated;
revoke all on function private.yufa_fx_snapshot_nodes(jsonb) from public, anon, authenticated;
revoke all on function private.yufa_state_fx_snapshots_valid(jsonb,jsonb) from public, anon, authenticated;
revoke all on function private.yufa_validate_fx_snapshots_before_save() from public, anon, authenticated;
