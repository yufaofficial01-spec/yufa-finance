-- Correctly treat absent optional FX snapshots as SQL NULL.
-- Legacy unchanged snapshots remain preserved; new or modified cross-currency values still require HMAC proof.
create or replace function private.yufa_state_fx_snapshots_valid(
  p_state jsonb,
  p_previous_state jsonb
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
  v_reporting_currency text;
  v_field text;
  v_wallet jsonb;
  v_old_wallet jsonb;
  v_expected_amount numeric;
begin
  if p_state is null or pg_catalog.jsonb_typeof(p_state) is distinct from 'object' then
    return false;
  end if;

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
    if v_snapshot is null or pg_catalog.jsonb_typeof(v_snapshot) <> 'object' then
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

  -- Validate reporting-currency snapshots and transfer-fee snapshots.
  -- A legacy unsigned snapshot is accepted only for the same transaction with unchanged inputs.
  v_reporting_currency := pg_catalog.upper(coalesce(
    nullif(pg_catalog.btrim(p_state #>> '{settings,reportingCurrency}'), ''),
    nullif(pg_catalog.btrim(p_state #>> '{settings,accountBaseCurrency}'), ''),
    nullif(pg_catalog.btrim(p_state #>> '{settings,currency}'), ''),
    'IDR'
  ));

  for v_tx in
    select tx.value
    from pg_catalog.jsonb_array_elements(
      case when pg_catalog.jsonb_typeof(p_state -> 'transactions') = 'array'
        then p_state -> 'transactions' else '[]'::jsonb end
    ) as tx(value)
  loop
    v_source_currency := null;
    select upper(coalesce(wallet.value ->> 'currency', 'IDR'))
      into v_source_currency
      from pg_catalog.jsonb_array_elements(
        case when pg_catalog.jsonb_typeof(p_state -> 'wallets') = 'array'
          then p_state -> 'wallets' else '[]'::jsonb end
      ) as wallet(value)
     where wallet.value ->> 'id' = v_tx ->> 'walletId'
     limit 1;
    v_source_currency := upper(coalesce(v_tx ->> 'currencyCode', v_source_currency, 'IDR'));

    v_old_tx := null;
    select old_tx.value
      into v_old_tx
      from pg_catalog.jsonb_array_elements(
        case when pg_catalog.jsonb_typeof(coalesce(p_previous_state, '{}'::jsonb) -> 'transactions') = 'array'
          then coalesce(p_previous_state, '{}'::jsonb) -> 'transactions' else '[]'::jsonb end
      ) as old_tx(value)
     where old_tx.value ->> 'id' = v_tx ->> 'id'
     limit 1;

    foreach v_field in array array['reportingConversion','feeReportingConversion']
    loop
      v_snapshot := v_tx -> v_field;
      if v_snapshot is null or pg_catalog.jsonb_typeof(v_snapshot) <> 'object' then
        continue;
      end if;

      if v_field = 'feeReportingConversion' then
        if coalesce(v_tx ->> 'adminFee', '') !~ '^[0-9]+([.][0-9]+)?$' then
          return false;
        end if;
        v_expected_amount := (v_tx ->> 'adminFee')::numeric;
      else
        if coalesce(v_tx ->> 'amount', '') !~ '^[0-9]+([.][0-9]+)?$' then
          return false;
        end if;
        v_expected_amount := (v_tx ->> 'amount')::numeric;
      end if;

      if v_expected_amount <= 0
         or v_snapshot ->> 'originalCurrency' is distinct from v_source_currency
         or v_snapshot ->> 'conversionCurrency' is distinct from v_reporting_currency
         or coalesce(v_snapshot ->> 'originalAmount', '') !~ '^[0-9]+([.][0-9]+)?$'
         or (v_snapshot ->> 'originalAmount')::numeric <> v_expected_amount then
        return false;
      end if;

      if v_old_tx is not null
         and v_old_tx ->> 'walletId' is not distinct from v_tx ->> 'walletId'
         and v_old_tx ->> 'currencyCode' is not distinct from v_tx ->> 'currencyCode'
         and v_old_tx ->> 'amount' is not distinct from v_tx ->> 'amount'
         and v_old_tx ->> 'adminFee' is not distinct from v_tx ->> 'adminFee'
         and v_old_tx -> v_field is not distinct from v_snapshot then
        continue;
      end if;

      if not private.yufa_fx_snapshot_valid(v_snapshot) then
        return false;
      end if;
    end loop;
  end loop;

  -- Investment manual-price conversions are also financial FX snapshots.
  -- Same-currency valuations are identity conversions; different-currency valuations require a signed proof.
  for v_wallet in
    select wallet.value
    from pg_catalog.jsonb_array_elements(
      case when pg_catalog.jsonb_typeof(p_state -> 'wallets') = 'array'
        then p_state -> 'wallets' else '[]'::jsonb end
    ) as wallet(value)
  loop
    v_snapshot := v_wallet -> 'investmentManualPriceConversionSnapshot';
    v_source_currency := upper(coalesce(
      v_wallet ->> 'investmentManualPriceCurrency',
      v_wallet ->> 'currency',
      'IDR'
    ));
    v_destination_currency := upper(coalesce(v_wallet ->> 'currency', 'IDR'));
    v_original_amount := null;
    v_conversion_amount := null;

    if coalesce(v_wallet ->> 'investmentManualPricePerGram', '') = '' then
      if pg_catalog.jsonb_typeof(v_snapshot) = 'object' then
        return false;
      end if;
      continue;
    end if;

    if coalesce(v_wallet ->> 'investmentManualPricePerGram', '') !~ '^[0-9]+([.][0-9]+)?$'
       or coalesce(
         v_wallet ->> 'investmentManualPriceOriginalPerGram',
         v_wallet ->> 'investmentManualPricePerGram',
         ''
       ) !~ '^[0-9]+([.][0-9]+)?$'
       or v_source_currency !~ '^[A-Z]{3}$'
       or v_destination_currency !~ '^[A-Z]{3}$' then
      return false;
    end if;

    v_original_amount := coalesce(
      v_wallet ->> 'investmentManualPriceOriginalPerGram',
      v_wallet ->> 'investmentManualPricePerGram'
    )::numeric;
    v_conversion_amount := (v_wallet ->> 'investmentManualPricePerGram')::numeric;
    if v_original_amount <= 0 or v_conversion_amount <= 0 then
      return false;
    end if;

    v_old_wallet := null;
    select old_wallet.value
      into v_old_wallet
      from pg_catalog.jsonb_array_elements(
        case when pg_catalog.jsonb_typeof(coalesce(p_previous_state, '{}'::jsonb) -> 'wallets') = 'array'
          then coalesce(p_previous_state, '{}'::jsonb) -> 'wallets' else '[]'::jsonb end
      ) as old_wallet(value)
     where old_wallet.value ->> 'id' = v_wallet ->> 'id'
     limit 1;

    if v_source_currency = v_destination_currency then
      if v_conversion_amount <> v_original_amount then
        return false;
      end if;
      if pg_catalog.jsonb_typeof(v_snapshot) = 'object' then
        if v_snapshot ->> 'originalCurrency' is distinct from v_source_currency
           or v_snapshot ->> 'conversionCurrency' is distinct from v_destination_currency
           or coalesce(v_snapshot ->> 'originalAmount', '') !~ '^[0-9]+([.][0-9]+)?$'
           or coalesce(v_snapshot ->> 'conversionAmount', '') !~ '^[0-9]+([.][0-9]+)?$'
           or (v_snapshot ->> 'originalAmount')::numeric <> v_original_amount
           or (v_snapshot ->> 'conversionAmount')::numeric <> v_conversion_amount
           or not private.yufa_fx_snapshot_valid(v_snapshot) then
          return false;
        end if;
      end if;
      continue;
    end if;

    if v_snapshot is null or pg_catalog.jsonb_typeof(v_snapshot) <> 'object' then
      if v_old_wallet is not null
         and v_old_wallet ->> 'currency' is not distinct from v_wallet ->> 'currency'
         and v_old_wallet ->> 'investmentMetal' is not distinct from v_wallet ->> 'investmentMetal'
         and v_old_wallet ->> 'investmentManualPriceOriginalPerGram' is not distinct from v_wallet ->> 'investmentManualPriceOriginalPerGram'
         and v_old_wallet ->> 'investmentManualPricePerGram' is not distinct from v_wallet ->> 'investmentManualPricePerGram'
         and v_old_wallet ->> 'investmentManualPriceCurrency' is not distinct from v_wallet ->> 'investmentManualPriceCurrency'
         and v_old_wallet -> 'investmentManualPriceConversionSnapshot' is not distinct from v_snapshot then
        continue;
      end if;
      return false;
    end if;

    if v_snapshot ->> 'originalCurrency' is distinct from v_source_currency
       or v_snapshot ->> 'conversionCurrency' is distinct from v_destination_currency
       or coalesce(v_snapshot ->> 'originalAmount', '') !~ '^[0-9]+([.][0-9]+)?$'
       or coalesce(v_snapshot ->> 'conversionAmount', '') !~ '^[0-9]+([.][0-9]+)?$'
       or (v_snapshot ->> 'originalAmount')::numeric <> v_original_amount
       or (v_snapshot ->> 'conversionAmount')::numeric <> v_conversion_amount then
      return false;
    end if;

    if v_old_wallet is not null
       and v_old_wallet ->> 'currency' is not distinct from v_wallet ->> 'currency'
       and v_old_wallet ->> 'investmentMetal' is not distinct from v_wallet ->> 'investmentMetal'
       and v_old_wallet ->> 'investmentManualPriceOriginalPerGram' is not distinct from v_wallet ->> 'investmentManualPriceOriginalPerGram'
       and v_old_wallet ->> 'investmentManualPricePerGram' is not distinct from v_wallet ->> 'investmentManualPricePerGram'
       and v_old_wallet ->> 'investmentManualPriceCurrency' is not distinct from v_wallet ->> 'investmentManualPriceCurrency'
       and v_old_wallet -> 'investmentManualPriceConversionSnapshot' is not distinct from v_snapshot then
      continue;
    end if;

    if not private.yufa_fx_snapshot_valid(v_snapshot) then
      return false;
    end if;
  end loop;

  return true;
exception
  when others then
    return false;
end;
$function$;

