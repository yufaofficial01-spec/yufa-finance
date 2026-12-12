(function (root) {
  'use strict';

  const CACHE_KEY = 'yufa_currency_rates_cache_v1';
  const CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000;
  const CACHE_REUSE_MS = 60 * 60 * 1000;
  const RATE_SCALE = 1000000000000n;
  const FALLBACK_CODES = Object.freeze([
    'AED','AFN','ALL','AMD','AOA','ARS','AUD','AWG','AZN','BAM','BBD','BDT','BHD','BIF','BMD','BND','BOB','BRL',
    'BSD','BTN','BWP','BYN','BZD','CAD','CDF','CHF','CLP','CNY','COP','CRC','CUP','CVE','CZK','DJF','DKK','DOP','DZD','EGP',
    'ERN','ETB','EUR','FJD','FKP','GBP','GEL','GHS','GIP','GMD','GNF','GTQ','GYD','HKD','HNL','HTG','HUF','IDR','ILS','INR',
    'IQD','IRR','ISK','JMD','JOD','JPY','KES','KGS','KHR','KMF','KRW','KWD','KYD','KZT','LAK','LBP','LKR','LRD','LSL','LYD',
    'MAD','MDL','MGA','MKD','MMK','MNT','MOP','MRU','MUR','MVR','MWK','MXN','MYR','MZN','NAD','NGN','NIO','NOK','NPR','NZD',
    'OMR','PAB','PEN','PGK','PHP','PKR','PLN','PYG','QAR','RON','RSD','RUB','RWF','SAR','SBD','SCR','SDG','SEK','SGD','SHP',
    'SLE','SOS','SRD','SSP','STN','SYP','SZL','THB','TJS','TMT','TND','TOP','TRY','TTD','TWD','TZS','UAH','UGX','USD','UYU',
    'UZS','VED','VES','VND','VUV','WST','XAF','XCD','XCG','XOF','XPF','YER','ZAR','ZMW','ZWG'
  ]);;

  const WITHDRAWN_OR_NON_CIRCULATING_CURRENCIES = new Set([
    'ANG','BGN','CUC','HRK','SLL','XDR','XSU','ZWL'
  ]);

  function supportedCodes() {
    try {
      if (typeof Intl.supportedValuesOf === 'function') {
        const values = Intl.supportedValuesOf('currency').filter(function (code) {
          return /^[A-Z]{3}$/.test(code) && !WITHDRAWN_OR_NON_CIRCULATING_CURRENCIES.has(code);
        });
        if (values.length) return Array.from(new Set(values.concat(FALLBACK_CODES))).sort();
      }
    } catch (_) {}
    return FALLBACK_CODES.filter(function (code) {
      return !WITHDRAWN_OR_NON_CIRCULATING_CURRENCIES.has(code);
    }).sort();
  }

  const CODES = Object.freeze(supportedCodes());
  const codeSet = new Set(CODES);
  // Freeze fraction digits so browser, Worker, and PostgreSQL agree even when ICU/CLDR versions differ.
  const ZERO_FRACTION_CURRENCIES = new Set([
    'BIF','CLP','DJF','GNF','ISK','JPY','KMF','KRW','PYG','RWF','UGX','VND','VUV','XAF','XOF','XPF'
  ]);
  const THREE_FRACTION_CURRENCIES = new Set(['BHD','IQD','JOD','KWD','LYD','OMR','TND']);
  const displayNameCache = new Map();
  const metadataCache = new Map();

  function normalizeCode(code) {
    const value = String(code || '').trim().toUpperCase();
    return codeSet.has(value) ? value : null;
  }

  function currencyMeta(code, locale) {
    const normalized = normalizeCode(code);
    if (!normalized) return null;
    const activeLocale = String(locale || 'en').trim() || 'en';
    const cacheKey = normalized + '|' + activeLocale;
    if (metadataCache.has(cacheKey)) return metadataCache.get(cacheKey);
    let name = normalized;
    let symbol = normalized;
    const fractionDigits = ZERO_FRACTION_CURRENCIES.has(normalized)
      ? 0
      : THREE_FRACTION_CURRENCIES.has(normalized) ? 3 : 2;
    let displayFractionDigits = fractionDigits;
    try {
      const names = new Intl.DisplayNames([activeLocale], { type: 'currency' });
      name = names.of(normalized) || normalized;
    } catch (_) {}
    try {
      const formatter = new Intl.NumberFormat(activeLocale, { style: 'currency', currency: normalized });
      displayFractionDigits = formatter.resolvedOptions().maximumFractionDigits;
      const parts = formatter.formatToParts(0);
      symbol = (parts.find(function (part) { return part.type === 'currency'; }) || {}).value || normalized;
    } catch (_) {}
    const result = Object.freeze({
      code: normalized,
      name: name,
      symbol: symbol,
      fractionDigits: fractionDigits,
      displayFractionDigits: displayFractionDigits
    });
    metadataCache.set(cacheKey, result);
    return result;
  }

  function getCurrencyCatalog(locale, query) {
    const needle = String(query || '').trim().toLocaleLowerCase(locale || 'en');
    return CODES.map(function (code) {
      const meta = currencyMeta(code, locale);
      return meta;
    }).filter(function (item) {
      return !needle || item.code.toLocaleLowerCase(locale || 'en').includes(needle) ||
        item.name.toLocaleLowerCase(locale || 'en').includes(needle);
    });
  }

  function decimalText(value) {
    if (typeof value === 'number') {
      if (!Number.isFinite(value)) return null;
      return String(value);
    }
    if (typeof value !== 'string') return null;
    let text = value.trim().replace(/[\s\u00a0\u202f]/g, '');
    if (!text) return null;
    text = text.replace(/[−–—]/g, '-');
    if (text.includes(',') && text.includes('.')) {
      const comma = text.lastIndexOf(',');
      const dot = text.lastIndexOf('.');
      const decimal = comma > dot ? ',' : '.';
      const grouping = decimal === ',' ? '.' : ',';
      text = text.split(grouping).join('');
      if (decimal === ',') text = text.replace(',', '.');
    } else if (text.includes(',')) {
      const pieces = text.split(',');
      if (pieces.length === 2 && pieces[1].length > 0 && pieces[1].length <= 4) text = pieces[0] + '.' + pieces[1];
      else text = pieces.join('');
    }
    if (!/^[+-]?(?:\d+|\d*\.\d+)$/.test(text)) return null;
    return text;
  }

  function decimalTextForLocale(value, locale) {
    if (typeof value === 'number') return decimalText(value);
    if (typeof value !== 'string') return null;
    let text = value.trim();
    if (!text) return null;
    text = text.replace(/[−–—]/g, '-');
    let group = ',', decimal = '.';
    try {
      const parts = new Intl.NumberFormat(locale || 'en-US').formatToParts(12345.6);
      group = parts.find(part => part.type === 'group')?.value || group;
      decimal = parts.find(part => part.type === 'decimal')?.value || decimal;
    } catch (_) {}
    text = text.replace(/[\u00a0\u202f\s]/g, '');
    if (group) text = text.split(group).join('');
    if (decimal && decimal !== '.') {
      const index = text.lastIndexOf(decimal);
      if (index >= 0) text = text.slice(0,index) + '.' + text.slice(index + decimal.length).replaceAll(decimal,'');
    }
    if (!/^[+-]?(?:\d+|\d*\.\d+)$/.test(text)) return null;
    return text;
  }

  function roundDivideHalfUp(numerator, denominator) {
    if (denominator <= 0n) throw new RangeError('denominator must be positive');
    const negative = numerator < 0n;
    const absolute = negative ? -numerator : numerator;
    let quotient = absolute / denominator;
    const remainder = absolute % denominator;
    if (remainder * 2n >= denominator) quotient += 1n;
    return negative ? -quotient : quotient;
  }

  function parseRateScaled(value) {
    const text = decimalText(value);
    if (!text || text.startsWith('-')) return null;
    const match = /^(\+)?(\d+)(?:\.(\d+))?$/.exec(text);
    if (!match) return null;
    const whole = BigInt(match[2]);
    const rawFraction = String(match[3] || '');
    const fraction = rawFraction.slice(0, 12).padEnd(12, '0');
    let scaled = whole * RATE_SCALE + BigInt(fraction || '0');
    // Match the server's canonical 12-decimal rate proof rounding.
    if (rawFraction.length > 12 && Number(rawFraction[12]) >= 5) scaled += 1n;
    return scaled > 0n ? scaled : null;
  }

  function toMinorUnits(value, code, locale) {
    const meta = currencyMeta(code, locale || 'en');
    if (!meta) return { ok: false, code: 'UNSUPPORTED_CURRENCY' };
    const text = locale ? decimalTextForLocale(value, locale) : decimalText(value);
    if (text === null) return { ok: false, code: 'INVALID_AMOUNT' };
    const match = /^([+-]?)(\d+)(?:\.(\d+))?$/.exec(text);
    if (!match) return { ok: false, code: 'INVALID_AMOUNT' };
    const fraction = match[3] || '';
    const scale = meta.fractionDigits;
    const retained = fraction.slice(0, scale).padEnd(scale, '0');
    const discarded = fraction.slice(scale);
    let minor = BigInt(match[2]) * (10n ** BigInt(scale)) + BigInt(retained || '0');
    if (discarded && Number(discarded[0]) >= 5) minor += 1n;
    if (match[1] === '-') minor = -minor;
    const max = BigInt(Number.MAX_SAFE_INTEGER);
    if (minor > max || minor < -max) return { ok: false, code: 'AMOUNT_OUT_OF_RANGE' };
    return {
      ok: true,
      currency: meta.code,
      fractionDigits: scale,
      minorUnits: minor.toString(),
      amount: Number(minor) / Math.pow(10, scale)
    };
  }

  function fromMinorUnits(minorUnits, code) {
    const meta = currencyMeta(code, 'en');
    if (!meta) return null;
    let minor;
    try { minor = typeof minorUnits === 'bigint' ? minorUnits : BigInt(String(minorUnits)); }
    catch (_) { return null; }
    const divisor = 10n ** BigInt(meta.fractionDigits);
    const negative = minor < 0n;
    const absolute = negative ? -minor : minor;
    const whole = absolute / divisor;
    const fraction = meta.fractionDigits ? (absolute % divisor).toString().padStart(meta.fractionDigits, '0') : '';
    return (negative ? '-' : '') + whole.toString() + (meta.fractionDigits ? '.' + fraction : '');
  }

  function formatMoney(amount, code, locale, options) {
    const meta = currencyMeta(code, locale || 'en');
    if (!meta) return String(amount);
    const number = typeof amount === 'number' ? amount : Number(amount);
    if (!Number.isFinite(number)) return '—';
    try {
      return new Intl.NumberFormat(locale || 'en', Object.assign({
        style: 'currency',
        currency: meta.code,
        minimumFractionDigits: meta.displayFractionDigits,
        maximumFractionDigits: meta.displayFractionDigits
      }, options || {})).format(number);
    } catch (_) {
      return meta.code + ' ' + number.toFixed(meta.displayFractionDigits);
    }
  }

  function convertMinorUnits(minorUnits, fromCurrency, toCurrency, rates) {
    const from = currencyMeta(fromCurrency, 'en');
    const to = currencyMeta(toCurrency, 'en');
    if (!from || !to) return { ok: false, code: 'UNSUPPORTED_CURRENCY' };
    if (!rates || typeof rates !== 'object' || !rates.rates) return { ok: false, code: 'RATES_UNAVAILABLE' };
    const fromRate = parseRateScaled(rates.rates[from.code]);
    const toRate = parseRateScaled(rates.rates[to.code]);
    if (!fromRate || !toRate) return { ok: false, code: 'RATE_NOT_AVAILABLE' };
    let amount;
    try { amount = typeof minorUnits === 'bigint' ? minorUnits : BigInt(String(minorUnits)); }
    catch (_) { return { ok: false, code: 'INVALID_AMOUNT' }; }
    const numerator = amount * toRate * (10n ** BigInt(to.fractionDigits));
    const denominator = fromRate * (10n ** BigInt(from.fractionDigits));
    const convertedMinor = roundDivideHalfUp(numerator, denominator);
    const max = BigInt(Number.MAX_SAFE_INTEGER);
    if (convertedMinor > max || convertedMinor < -max) return { ok: false, code: 'AMOUNT_OUT_OF_RANGE' };
    return {
      ok: true,
      fromCurrency: from.code,
      toCurrency: to.code,
      sourceMinorUnits: amount.toString(),
      targetMinorUnits: convertedMinor.toString(),
      targetAmount: Number(convertedMinor) / Math.pow(10, to.fractionDigits),
      exchangeRate: (Number(toRate) / Number(fromRate)).toPrecision(14)
    };
  }

  function saveRatesCache(payload) {
    try {
      if (!root.localStorage) return false;
      root.localStorage.setItem(CACHE_KEY, JSON.stringify(payload));
      return true;
    } catch (_) {
      return false;
    }
  }

  function readRatesCache() {
    try {
      if (!root.localStorage) return null;
      const parsed = JSON.parse(root.localStorage.getItem(CACHE_KEY) || 'null');
      if (!parsed || parsed.version !== 1 || !parsed.rates || !parsed.base) return null;
      if (!Number.isFinite(Date.parse(parsed.updatedAt))) return null;
      return parsed;
    } catch (_) {
      return null;
    }
  }

  async function fetchLatestRates(baseCurrency, options) {
    const base = normalizeCode(baseCurrency || 'USD');
    if (!base) return { ok: false, status: 'unsupported-base', code: 'UNSUPPORTED_CURRENCY' };
    const opts = options || {};
    const now = Date.now();
    const cached = readRatesCache();
    if (opts.force !== true && cached && cached.base === base &&
        now - Date.parse(cached.updatedAt) <= CACHE_MAX_AGE_MS &&
        root.navigator && root.navigator.onLine === false) {
      return Object.assign({}, cached, { ok: true, status: 'cache', stale: false });
    }
    const lastReceivedAt = Date.parse(cached && cached.receivedAt || '');
    if (opts.force !== true && cached && cached.base === base &&
        cached.proofsAvailable === true && Number(cached.proofVersion) === 1 &&
        now - Date.parse(cached.updatedAt) <= CACHE_MAX_AGE_MS &&
        Number.isFinite(lastReceivedAt) && now - lastReceivedAt < CACHE_REUSE_MS) {
      return Object.assign({}, cached, { ok:true, status:'cache', stale:false });
    }
    if (root.navigator && root.navigator.onLine === false) {
      if (cached && cached.base === base) return Object.assign({}, cached, {
        ok: true, status: now - Date.parse(cached.updatedAt) <= CACHE_MAX_AGE_MS ? 'cache' : 'stale-cache',
        stale: now - Date.parse(cached.updatedAt) > CACHE_MAX_AGE_MS
      });
      return { ok: false, status: 'offline-no-cache', code: 'RATES_NOT_CACHED' };
    }
    try {
      const response = await root.fetch('/market-data/fx?base=' + encodeURIComponent(base), {
        method: 'GET',
        headers: { Accept: 'application/json' },
        cache: 'no-store',
        signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(10000) : undefined
      });
      if (!response.ok) throw new Error('FX_HTTP_' + response.status);
      const data = await response.json();
      const providerTimestamp = Date.parse(data && data.updatedAt || '');
      if (!data || data.base !== base || !data.rates || typeof data.rates !== 'object' ||
          !Number.isFinite(providerTimestamp)) throw new Error('FX_RESPONSE_INVALID');
      if (providerTimestamp - now > 5 * 60 * 1000) throw new Error('FX_PROVIDER_TIMESTAMP_IN_FUTURE');
      const providerDataStale = now - providerTimestamp > CACHE_MAX_AGE_MS;
      const validatedRates = {};
      for (const code of CODES) {
        const value = Number(data.rates[code]);
        if (Number.isFinite(value) && value > 0 && value < 1000000000) validatedRates[code] = String(value);
      }
      if (!validatedRates[base]) validatedRates[base] = '1';
      const validatedProofs = {};
      if (Number(data.proofVersion) === 1 && data.proofsAvailable === true &&
          data.rateProofs && typeof data.rateProofs === 'object') {
        for (const code of Object.keys(validatedRates)) {
          const signature = data.rateProofs[code];
          if (typeof signature === 'string' && /^[a-f0-9]{64}$/i.test(signature)) {
            validatedProofs[code] = signature.toLowerCase();
          }
        }
      }
      const proofsAvailable = Object.keys(validatedRates).length > 0 &&
        Object.keys(validatedProofs).length === Object.keys(validatedRates).length;
      const normalized = {
        version: 1,
        base: base,
        rates: validatedRates,
        updatedAt: data.updatedAt,
        nextUpdateAt: data.nextUpdateAt || null,
        provider: String(data.provider || 'ExchangeRate-API Open Access'),
        attribution: String(data.attribution || 'Rates are indicative and may be delayed.'),
        proofVersion: proofsAvailable ? 1 : 0,
        proofsAvailable,
        rateProofs: proofsAvailable ? validatedProofs : {},
        receivedAt: new Date().toISOString()
      };
      saveRatesCache(normalized);
      return Object.assign({}, normalized, {
        ok: true,
        status: providerDataStale ? 'stale-source' : 'fresh',
        stale: providerDataStale,
        ...(providerDataStale ? { warning: 'FX_PROVIDER_DATA_STALE' } : {})
      });
    } catch (error) {
      if (cached && cached.base === base) return Object.assign({}, cached, {
        ok: true, status: Date.now() - Date.parse(cached.updatedAt) > CACHE_MAX_AGE_MS ? 'stale-cache' : 'cache',
        stale: Date.now() - Date.parse(cached.updatedAt) > CACHE_MAX_AGE_MS,
        warning: String(error && error.message || 'FX_SOURCE_UNAVAILABLE')
      });
      return { ok: false, status: 'unavailable', code: String(error && error.message || 'FX_SOURCE_UNAVAILABLE') };
    }
  }

  function createConversionSnapshot(amount, fromCurrency, toCurrency, rates, locale) {
    const from = normalizeCode(fromCurrency);
    const to = normalizeCode(toCurrency);
    const source = toMinorUnits(amount, from, locale);
    if (!source.ok) return source;
    const sourceAmount = fromMinorUnits(source.minorUnits, from);
    const sourceNumber = Number(sourceAmount);
    if (!Number.isFinite(sourceNumber)) return { ok: false, code: 'AMOUNT_OUT_OF_RANGE' };

    if (from === to) {
      return {
        ok: true,
        originalAmount: sourceNumber,
        originalCurrency: from,
        conversionAmount: sourceNumber,
        conversionCurrency: to,
        exchangeRate: 1,
        rateTimestamp: new Date().toISOString(),
        rateSource: 'Identity conversion',
        rateBaseCurrency: from,
        rateStatus: 'identity',
        roundingMode: 'HALF_UP',
        precision: {
          originalFractionDigits: source.fractionDigits,
          conversionFractionDigits: currencyMeta(to, 'en').fractionDigits
        }
      };
    }

    const providerTimestamp = Date.parse(rates && rates.updatedAt || '');
    const now = Date.now();
    const status = String(rates && rates.status || 'fresh');
    if (!rates || Number(rates.proofVersion) !== 1 || rates.proofsAvailable !== true ||
        !rates.rateProofs || !Number.isFinite(providerTimestamp) ||
        providerTimestamp > now + 5 * 60 * 1000 ||
        now - providerTimestamp > CACHE_MAX_AGE_MS ||
        !['fresh', 'cache'].includes(status)) {
      return { ok: false, code: 'FX_RATE_PROOF_REQUIRED' };
    }

    const base = normalizeCode(rates.base);
    const sourceRate = String(rates.rates && rates.rates[from] || '');
    const targetRate = String(rates.rates && rates.rates[to] || '');
    const sourceSignature = rates.rateProofs[from];
    const targetSignature = rates.rateProofs[to];
    if (!base || !parseRateScaled(sourceRate) || !parseRateScaled(targetRate) ||
        typeof sourceSignature !== 'string' || !/^[a-f0-9]{64}$/i.test(sourceSignature) ||
        typeof targetSignature !== 'string' || !/^[a-f0-9]{64}$/i.test(targetSignature) ||
        typeof rates.provider !== 'string' || !rates.provider.trim()) {
      return { ok: false, code: 'FX_RATE_PROOF_REQUIRED' };
    }

    const converted = convertMinorUnits(source.minorUnits, from, to, rates);
    if (!converted.ok) return converted;
    const targetAmount = fromMinorUnits(converted.targetMinorUnits, to);
    const targetNumber = Number(targetAmount);
    if (!Number.isFinite(targetNumber)) return { ok: false, code: 'AMOUNT_OUT_OF_RANGE' };
    const canonicalRate = value => {
      const fixed = Number(value).toFixed(12);
      return fixed.replace(/0+$/, '').replace(/\.$/, '');
    };

    return {
      ok: true,
      originalAmount: sourceNumber,
      originalCurrency: from,
      conversionAmount: targetNumber,
      conversionCurrency: to,
      exchangeRate: converted.exchangeRate,
      rateTimestamp: rates.updatedAt,
      rateSource: rates.provider,
      rateBaseCurrency: base,
      rateStatus: status,
      rateProof: {
        version: 1,
        baseCurrency: base,
        sourceCurrency: from,
        sourceRate: canonicalRate(sourceRate),
        sourceSignature: sourceSignature.toLowerCase(),
        targetCurrency: to,
        targetRate: canonicalRate(targetRate),
        targetSignature: targetSignature.toLowerCase(),
        updatedAt: rates.updatedAt,
        provider: rates.provider
      },
      roundingMode: 'HALF_UP',
      precision: {
        originalFractionDigits: source.fractionDigits,
        conversionFractionDigits: currencyMeta(to, 'en').fractionDigits
      }
    };
  }

  const api = Object.freeze({
    cacheKey: CACHE_KEY,
    cacheMaxAgeMs: CACHE_MAX_AGE_MS,
    getCurrencyCodes: function () { return CODES.slice(); },
    normalizeCode: normalizeCode,
    getCurrency: currencyMeta,
    getCurrencyCatalog: getCurrencyCatalog,
    toMinorUnits: toMinorUnits,
    fromMinorUnits: fromMinorUnits,
    formatMoney: formatMoney,
    convertMinorUnits: convertMinorUnits,
    fetchLatestRates: fetchLatestRates,
    readRatesCache: readRatesCache,
    createConversionSnapshot: createConversionSnapshot,
    isRatesFresh: function (rates, maxAgeMs) {
      const timestamp = Date.parse(rates && rates.updatedAt || '');
      return Number.isFinite(timestamp) && Date.now() - timestamp <= (Number(maxAgeMs) > 0 ? Number(maxAgeMs) : CACHE_MAX_AGE_MS);
    }
  });
  root.YufaCurrency = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
