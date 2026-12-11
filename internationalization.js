(function (root) {
  'use strict';

  const LANGUAGE_LOCALES = Object.freeze({ id: 'id-ID', en: 'en-US', ar: 'ar' });
  const LANGUAGE_NAMES = Object.freeze({ id: 'Bahasa Indonesia', en: 'English', ar: 'العربية' });
  const COMMON_CURRENCIES = Object.freeze(['USD','IDR','MAD','EGP','LBP','EUR','GBP','SAR','AED','JPY','MYR','AUD']);
  const MESSAGES = Object.freeze({
    id: {
      heading: 'Preferensi Internasional',
      description: 'Atur bahasa, wilayah, dan zona waktu akun secara terpisah.',
      language: 'Bahasa aplikasi',
      country: 'Negara atau wilayah',
      countryHint: 'Contoh: Indonesia, Morocco, Egypt',
      timezoneMode: 'Zona waktu',
      auto: 'Otomatis mengikuti perangkat',
      manual: 'Pilih secara manual',
      timezoneSearch: 'Cari kota atau zona waktu',
      timezone: 'Zona waktu aktif',
      preview: 'Waktu lokal saat ini',
      save: 'Simpan preferensi',
      saving: 'Menyimpan…',
      saved: 'Preferensi tersimpan dan diverifikasi di cloud.',
      localSaved: 'Tersimpan pada perangkat. Sinkronisasi cloud belum terkonfirmasi.',
      saveFailed: 'Preferensi tidak dapat disimpan. Data sebelumnya dipertahankan.',
      converter: 'Kurs Mata Uang',
      converterDescription: 'Konversi berdasarkan kurs publik terakhir yang berhasil diambil. Bukan kurs real-time.',
      amount: 'Nominal',
      from: 'Dari',
      to: 'Ke',
      convert: 'Konversi',
      converting: 'Memuat kurs…',
      result: 'Hasil konversi',
      rate: 'Kurs yang digunakan',
      fresh: 'Data kurs diperbarui dari sumber.',
      cached: 'Menggunakan data kurs cache.',
      stale: 'Data kurs cache sudah melewati batas kesegaran 24 jam.',
      unavailable: 'Sumber kurs tidak tersedia dan belum ada cache yang dapat digunakan.',
      updated: 'Pembaruan sumber',
      source: 'Sumber',
      noResult: 'Masukkan nominal dan pilih mata uang untuk melakukan konversi.',
      invalidAmount: 'Nominal tidak valid untuk mata uang yang dipilih.',
      rateUnavailable: 'Kurs untuk pasangan mata uang ini belum tersedia.',
      technicalZone: 'Zona waktu',
      technicalCurrency: 'Kode mata uang'
    },
    en: {
      heading: 'International Preferences',
      description: 'Set the account language, region, and time zone independently.',
      language: 'Application language',
      country: 'Country or region',
      countryHint: 'Example: Indonesia, Morocco, Egypt',
      timezoneMode: 'Time zone',
      auto: 'Automatically follow device',
      manual: 'Choose manually',
      timezoneSearch: 'Search city or time zone',
      timezone: 'Active time zone',
      preview: 'Current local time',
      save: 'Save preferences',
      saving: 'Saving…',
      saved: 'Preferences saved and verified in the cloud.',
      localSaved: 'Saved on this device. Cloud synchronization is not confirmed.',
      saveFailed: 'Preferences could not be saved. Previous values were preserved.',
      converter: 'Currency Exchange',
      converterDescription: 'Conversion uses the latest successfully retrieved public rates. Rates are not real-time.',
      amount: 'Amount',
      from: 'From',
      to: 'To',
      convert: 'Convert',
      converting: 'Loading rates…',
      result: 'Converted amount',
      rate: 'Applied exchange rate',
      fresh: 'Rates were refreshed from the provider.',
      cached: 'Using cached exchange rates.',
      stale: 'Cached rates are older than the 24-hour freshness window.',
      unavailable: 'Rate provider is unavailable and no usable cache exists.',
      updated: 'Provider update',
      source: 'Source',
      noResult: 'Enter an amount and choose currencies to convert.',
      invalidAmount: 'The amount is invalid for the selected currency.',
      rateUnavailable: 'The exchange rate for this currency pair is not available.',
      technicalZone: 'Time zone',
      technicalCurrency: 'Currency code'
    },
    ar: {
      heading: 'التفضيلات الدولية',
      description: 'يمكنك ضبط لغة الحساب والبلد والمنطقة الزمنية بشكل مستقل.',
      language: 'لغة التطبيق',
      country: 'البلد أو المنطقة',
      countryHint: 'مثال: إندونيسيا، المغرب، مصر',
      timezoneMode: 'المنطقة الزمنية',
      auto: 'اتباع إعدادات الجهاز تلقائياً',
      manual: 'اختيار يدوي',
      timezoneSearch: 'ابحث عن مدينة أو منطقة زمنية',
      timezone: 'المنطقة الزمنية النشطة',
      preview: 'الوقت المحلي الحالي',
      save: 'حفظ التفضيلات',
      saving: 'جارٍ الحفظ…',
      saved: 'تم حفظ التفضيلات والتحقق منها في السحابة.',
      localSaved: 'تم الحفظ على هذا الجهاز. لم يتم تأكيد المزامنة السحابية.',
      saveFailed: 'تعذر حفظ التفضيلات. تم الاحتفاظ بالقيم السابقة.',
      converter: 'تحويل العملات',
      converterDescription: 'يعتمد التحويل على أحدث أسعار عامة تم جلبها بنجاح، وليست أسعاراً لحظية.',
      amount: 'المبلغ',
      from: 'من',
      to: 'إلى',
      convert: 'تحويل',
      converting: 'جارٍ تحميل الأسعار…',
      result: 'قيمة التحويل',
      rate: 'سعر الصرف المستخدم',
      fresh: 'تم تحديث الأسعار من المصدر.',
      cached: 'يتم استخدام أسعار مخزنة مؤقتاً.',
      stale: 'تجاوزت الأسعار المخزنة مدة الصلاحية البالغة 24 ساعة.',
      unavailable: 'مصدر الأسعار غير متاح ولا توجد بيانات مخزنة صالحة.',
      updated: 'آخر تحديث للمصدر',
      source: 'المصدر',
      noResult: 'أدخل المبلغ واختر العملتين للتحويل.',
      invalidAmount: 'المبلغ غير صالح للعملة المحددة.',
      rateUnavailable: 'سعر الصرف لهذا الزوج غير متاح.',
      technicalZone: 'المنطقة الزمنية',
      technicalCurrency: 'رمز العملة'
    }
  });

  function safeLanguage(value) {
    const code = String(value || '').toLowerCase().split('-')[0];
    return Object.prototype.hasOwnProperty.call(LANGUAGE_LOCALES, code) ? code : 'id';
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (character) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character];
    });
  }

  function bridge() {
    return root.YUFA_INTL_BRIDGE && typeof root.YUFA_INTL_BRIDGE.getState === 'function'
      ? root.YUFA_INTL_BRIDGE : null;
  }

  function readPreferences() {
    const api = bridge();
    const state = api ? api.getState() : {};
    const settings = state && state.settings && typeof state.settings === 'object' ? state.settings : {};
    const saved = settings.internationalization && typeof settings.internationalization === 'object'
      ? settings.internationalization : {};
    const legacyLocale = String(settings.locale || state.ui && state.ui.locale || 'id-ID');
    const browserLanguage = String(root.navigator && root.navigator.language || 'id').toLowerCase().split('-')[0];
    const inferred = Object.prototype.hasOwnProperty.call(LANGUAGE_LOCALES, browserLanguage) ? browserLanguage : 'id';
    const legacyChoice = legacyLocale !== 'id-ID' ? legacyLocale : inferred;
    const deviceZone = root.YufaTimezone ? root.YufaTimezone.getDeviceTimeZone() : 'UTC';
    return {
      language: safeLanguage(saved.language || legacyChoice),
      country: String(saved.country || ''),
      timezoneMode: saved.timezoneMode === 'manual' ? 'manual' : 'auto',
      timezone: root.YufaTimezone && root.YufaTimezone.isValidTimeZone(saved.timezone)
        ? String(saved.timezone) : deviceZone
    };
  }

  let previewLanguage = null;

  function getLanguage() {
    return previewLanguage || readPreferences().language;
  }

  function getLocale() {
    return LANGUAGE_LOCALES[getLanguage()];
  }

  function getTimeZone() {
    const prefs = readPreferences();
    return root.YufaTimezone ? root.YufaTimezone.resolveTimeZone(prefs) : 'UTC';
  }

  function translate(key, values) {
    const language = getLanguage();
    const table = MESSAGES[language] || MESSAGES.id;
    let value = table[key] || MESSAGES.id[key] || String(key);
    Object.keys(values || {}).forEach(function (name) {
      value = value.replace(new RegExp('\\{' + name + '\\}', 'g'), String(values[name]));
    });
    return value;
  }

  function applyDirection() {
    const language = getLanguage();
    const locale = LANGUAGE_LOCALES[language];
    const direction = language === 'ar' ? 'rtl' : 'ltr';
    const html = root.document && root.document.documentElement;
    if (!html) return;
    html.lang = language;
    html.dir = direction;
    html.dataset.locale = language;
    html.dataset.yufaDirection = direction;
    const styleId = 'yufa-international-direction-style';
    if (!root.document.getElementById(styleId)) {
      const style = root.document.createElement('style');
      style.id = styleId;
      style.textContent = [
        'html[dir="rtl"] #app-root,html[dir="rtl"] #app-shell{direction:rtl;text-align:start}',
        'html[dir="rtl"] #app-root input[type="email"],html[dir="rtl"] #app-root input[type="url"],html[dir="rtl"] #app-root input[dir="ltr"],html[dir="rtl"] #app-root code,html[dir="rtl"] #app-root .yufa-ltr{direction:ltr;unicode-bidi:isolate;text-align:left}',
        'html[dir="rtl"] #app-root [data-directional="ltr"]{direction:ltr;unicode-bidi:isolate}',
        'html[dir="rtl"] #app-root .yufa-settings-section summary{ text-align:start }',
        'html[dir="rtl"] #app-root table{direction:rtl}',
        'html[dir="rtl"] #app-root .yufa-intl-timezone-preview{direction:ltr;unicode-bidi:isolate;text-align:start}'
      ].join('\n');
      root.document.head.appendChild(style);
    }
    root.document.dispatchEvent(new CustomEvent('yufa:internationalization-changed', {
      detail: { language: language, locale: locale, direction: direction, timeZone: getTimeZone() }
    }));
  }

  function applyDataI18n(scope) {
    const container = scope || root.document;
    if (!container || !container.querySelectorAll) return;
    container.querySelectorAll('[data-yufa-i18n]').forEach(function (element) {
      const key = element.getAttribute('data-yufa-i18n');
      if (key) element.textContent = translate(key);
    });
    container.querySelectorAll('[data-yufa-i18n-placeholder]').forEach(function (element) {
      const key = element.getAttribute('data-yufa-i18n-placeholder');
      if (key) element.setAttribute('placeholder', translate(key));
    });
    container.querySelectorAll('[data-yufa-i18n-aria]').forEach(function (element) {
      const key = element.getAttribute('data-yufa-i18n-aria');
      if (key) element.setAttribute('aria-label', translate(key));
    });
  }

  function formatDate(value, options) {
    const date = value instanceof Date ? value : new Date(value);
    if (!Number.isFinite(date.getTime())) return '—';
    try {
      return new Intl.DateTimeFormat(getLocale(), Object.assign({
        dateStyle: 'medium', timeZone: getTimeZone()
      }, options || {})).format(date);
    } catch (_) {
      return date.toISOString().slice(0, 10);
    }
  }

  function formatDateTime(value, options) {
    const date = value instanceof Date ? value : new Date(value);
    if (!Number.isFinite(date.getTime())) return '—';
    try {
      return new Intl.DateTimeFormat(getLocale(), Object.assign({
        dateStyle: 'medium', timeStyle: 'short', timeZone: getTimeZone()
      }, options || {})).format(date);
    } catch (_) {
      return date.toISOString();
    }
  }

  function formatTime(value, options) {
    const date = value instanceof Date ? value : new Date(value);
    if (!Number.isFinite(date.getTime())) return '—';
    try {
      return new Intl.DateTimeFormat(getLocale(), Object.assign({
        hour: '2-digit', minute: '2-digit', timeZone: getTimeZone()
      }, options || {})).format(date);
    } catch (_) {
      return date.toISOString().slice(11, 16);
    }
  }

  function makeOption(value, label) {
    const option = root.document.createElement('option');
    option.value = value;
    option.textContent = label;
    return option;
  }

  function mountExchangePanel(scope, prefs) {
    const currency = root.YufaCurrency;
    if (!currency) return;
    let locale = LANGUAGE_LOCALES[prefs.language];
    let catalog = currency.getCurrencyCatalog(locale);
    const common = COMMON_CURRENCIES.filter(function (code) { return currency.normalizeCode(code); });
    const defaultFrom = currency.normalizeCode(prefs.baseCurrency) || 'IDR';
    const defaultTo = currency.normalizeCode(prefs.wealthCurrency) || 'USD';
    const amount = scope.querySelector('#yufa-intl-fx-amount');
    const from = scope.querySelector('#yufa-intl-fx-from');
    const to = scope.querySelector('#yufa-intl-fx-to');
    const convertButton = scope.querySelector('#yufa-intl-fx-convert');
    const result = scope.querySelector('#yufa-intl-fx-result');
    const details = scope.querySelector('#yufa-intl-fx-details');
    const status = scope.querySelector('#yufa-intl-fx-status');
    if (!amount || !from || !to || !convertButton || !result || !status) return;
    const fillSelect = function (select, selected) {
      select.replaceChildren();
      const list = catalog.slice().sort(function (a, b) {
        const ai = common.indexOf(a.code), bi = common.indexOf(b.code);
        if (ai >= 0 || bi >= 0) return (ai < 0 ? 999 : ai) - (bi < 0 ? 999 : bi);
        return a.name.localeCompare(b.name, locale);
      });
      list.forEach(function (item) {
        select.appendChild(makeOption(item.code, item.name + ' (' + item.code + ')'));
      });
      select.value = currency.normalizeCode(selected) || 'IDR';
    };
    fillSelect(from, defaultFrom);
    fillSelect(to, defaultTo);
    const setLocale = function (nextLocale) {
      const selectedFrom = from.value;
      const selectedTo = to.value;
      locale = nextLocale || 'en-US';
      catalog = currency.getCurrencyCatalog(locale);
      fillSelect(from, selectedFrom);
      fillSelect(to, selectedTo);
    };
    amount.value = amount.value || '1';
    status.dataset.translationKey = 'noResult';
    convertButton.addEventListener('click', async function () {
      status.dataset.translationKey = 'converting';
      if (convertButton.disabled) return;
      convertButton.disabled = true;
      status.textContent = translate('converting');
      result.textContent = '—';
      if (details) details.textContent = '';
      try {
        const base = from.value;
        const parsed = currency.toMinorUnits(amount.value, base);
        if (!parsed.ok) {
          status.dataset.translationKey = 'invalidAmount';
          status.textContent = translate('invalidAmount');
          return;
        }
        const rates = await currency.fetchLatestRates(base);
        if (!rates.ok) {
          status.dataset.translationKey = 'unavailable';
          status.textContent = translate('unavailable');
          return;
        }
        const converted = currency.convertMinorUnits(parsed.minorUnits, base, to.value, rates);
        if (!converted.ok) {
          status.dataset.translationKey = 'rateUnavailable';
          status.textContent = translate('rateUnavailable');
          return;
        }
        const formatted = currency.formatMoney(converted.targetAmount, to.value, locale);
        const rateLabel = currency.formatMoney(1, to.value, locale) + ' = ' +
          currency.formatMoney(Number(rates.rates[to.value]), to.value, locale) + ' / ' + base;
        result.textContent = formatted;
        const updateDate = formatDateTime(rates.updatedAt);
        const statusText = rates.status === 'fresh' ? translate('fresh')
          : rates.status === 'stale-cache' || rates.stale ? translate('stale') : translate('cached');
        details.textContent = translate('rate') + ': 1 ' + base + ' = ' +
          Number(rates.rates[to.value]).toLocaleString(locale, { maximumFractionDigits: 8 }) + ' ' + to.value;
        status.textContent = statusText + ' ' + translate('updated') + ': ' + updateDate +
          ' · ' + translate('source') + ': ' + rates.provider;
        status.dataset.rateStatus = rates.status;
        status.dataset.translationKey = rates.status === 'fresh' ? 'fresh' : rates.status === 'stale-cache' || rates.stale ? 'stale' : 'cached';
        scope.dataset.lastRateBase = base;
      } catch (error) {
        status.dataset.translationKey = 'unavailable';
        status.textContent = translate('unavailable') + ' (' + String(error && error.message || 'error') + ')';
      } finally {
        convertButton.disabled = false;
      }
    });
    amount.addEventListener('keydown', function (event) {
      if (event.key === 'Enter') convertButton.click();
    });
    convertButton.click();
    return { setLocale: setLocale };
  }

  function verifyCloudPreferences(expected) {
    return (async function () {
      if (root.YUFA_AUTH_SIGNED_IN !== true || root.YUFA_CLOUD_CONNECTED !== true) return false;
      const adapter = root.YufaSupabaseCloudSessionAdapter;
      if (!adapter || typeof adapter.currentSession !== 'function' || typeof adapter.fetchMyData !== 'function') return false;
      const session = await adapter.currentSession();
      if (!session || !session.user || !session.user.id) return false;
      const remote = await adapter.fetchMyData(session);
      const actual = remote && remote.exists && remote.document && remote.document.state &&
        remote.document.state.settings && remote.document.state.settings.internationalization;
      if (!actual) return false;
      return actual.language === expected.language &&
        actual.country === expected.country &&
        actual.timezoneMode === expected.timezoneMode &&
        actual.timezone === expected.timezone;
    })();
  }

  function mountSettingsSection() {
    const main = root.document && root.document.getElementById('app-main');
    if (!main || !root.YufaCurrency || !root.YufaTimezone) return;
    if (!main.querySelector('#yufa-intl-settings-section') &&
        main.querySelector('#yufa-profile-security-account')) {
      const prefs = readPreferences();
      const section = root.document.createElement('section');
      section.id = 'yufa-intl-settings-section';
      section.className = 'yufa-settings-section p-4';
        const message = function (key) { return escapeHtml(translate(key)); };
      section.innerHTML =
        '<details id="yufa-intl-settings-details">' +
          '<summary class="flex items-center justify-between gap-3">' +
            '<span><strong class="text-sm text-yufa-primary">' + message('heading') + '</strong>' +
            '<small class="block text-[11px] text-yufa-secondary mt-1">' + message('description') + '</small></span>' +
            '<span class="yufa-chevron" aria-hidden="true">⌄</span>' +
          '</summary>' +
          '<div class="pt-3 space-y-4">' +
            '<div class="grid grid-cols-1 sm:grid-cols-2 gap-3">' +
              '<label class="block text-xs font-semibold text-yufa-secondary">' + message('language') +
                '<select id="yufa-intl-language" class="yufa-field mt-1 w-full px-3">' +
                  '<option value="id">Bahasa Indonesia</option><option value="en">English</option><option value="ar">العربية</option>' +
                '</select></label>' +
              '<label class="block text-xs font-semibold text-yufa-secondary">' + message('country') +
                '<input id="yufa-intl-country" type="text" maxlength="80" class="yufa-field mt-1 w-full px-3" placeholder="' + message('countryHint') + '">' +
              '</label>' +
              '<label class="block text-xs font-semibold text-yufa-secondary">' + message('timezoneMode') +
                '<select id="yufa-intl-timezone-mode" class="yufa-field mt-1 w-full px-3">' +
                  '<option value="auto">' + message('auto') + '</option><option value="manual">' + message('manual') + '</option>' +
                '</select></label>' +
              '<label class="block text-xs font-semibold text-yufa-secondary">' + message('timezoneSearch') +
                '<input id="yufa-intl-timezone-search" type="search" class="yufa-field mt-1 w-full px-3" placeholder="' + message('timezoneSearch') + '">' +
              '</label>' +
              '<label class="block text-xs font-semibold text-yufa-secondary sm:col-span-2">' + message('timezone') +
                '<select id="yufa-intl-timezone" class="yufa-field mt-1 w-full px-3"></select></label>' +
            '</div>' +
            '<div class="yufa-intl-timezone-preview rounded-xl border border-yufa-border bg-yufa-elevated p-3">' +
              '<p class="text-[10px] text-yufa-secondary">' + message('preview') + '</p>' +
              '<p id="yufa-intl-timezone-clock" class="mt-1 text-sm font-bold text-yufa-primary yufa-intl-timezone-preview" dir="ltr">—</p>' +
              '<p id="yufa-intl-timezone-offset" class="mt-1 text-[10px] text-yufa-secondary">—</p>' +
            '</div>' +
            '<p id="yufa-intl-settings-status" class="text-xs text-yufa-secondary" role="status" aria-live="polite"></p>' +
            '<button id="yufa-intl-settings-save" type="button" class="yufa-btn-primary min-h-[44px] w-full rounded-xl font-bold">' + message('save') + '</button>' +
            '<section class="rounded-xl border border-yufa-border p-3 space-y-3">' +
              '<div><h3 class="text-sm font-bold text-yufa-primary">' + message('converter') + '</h3>' +
              '<p class="mt-1 text-[10px] leading-5 text-yufa-secondary">' + message('converterDescription') + '</p></div>' +
              '<div class="grid grid-cols-1 sm:grid-cols-2 gap-2">' +
                '<label class="block text-xs text-yufa-secondary">' + message('amount') +
                  '<input id="yufa-intl-fx-amount" inputmode="decimal" class="yufa-field mt-1 w-full px-3" value="1"></label>' +
                '<label class="block text-xs text-yufa-secondary">' + message('from') +
                  '<select id="yufa-intl-fx-from" class="yufa-field mt-1 w-full px-3"></select></label>' +
                '<label class="block text-xs text-yufa-secondary">' + message('to') +
                  '<select id="yufa-intl-fx-to" class="yufa-field mt-1 w-full px-3"></select></label>' +
                '<div class="flex items-end"><button id="yufa-intl-fx-convert" type="button" class="yufa-dashboard-action min-h-[44px] w-full">' + message('convert') + '</button></div>' +
              '</div>' +
              '<div class="rounded-lg bg-yufa-elevated p-3">' +
                '<p class="text-[10px] text-yufa-secondary">' + message('result') + '</p>' +
                '<p id="yufa-intl-fx-result" class="mt-1 text-xl font-extrabold text-yufa-primary" dir="auto">—</p>' +
                '<p id="yufa-intl-fx-details" class="mt-1 text-[10px] text-yufa-secondary"></p>' +
                '<p id="yufa-intl-fx-status" class="mt-2 text-[10px] text-yufa-secondary" role="status" aria-live="polite">' + message('noResult') + '</p>' +
              '</div>' +
            '</section>' +
          '</div>' +
        '</details>';
      main.appendChild(section);

      const current = readPreferences();
      const languageSelect = section.querySelector('#yufa-intl-language');
      const countryInput = section.querySelector('#yufa-intl-country');
      const modeSelect = section.querySelector('#yufa-intl-timezone-mode');
      const zoneSearch = section.querySelector('#yufa-intl-timezone-search');
      const zoneSelect = section.querySelector('#yufa-intl-timezone');
      const saveButton = section.querySelector('#yufa-intl-settings-save');
      const status = section.querySelector('#yufa-intl-settings-status');
      languageSelect.value = current.language;
      countryInput.value = current.country;
      modeSelect.value = current.timezoneMode;
      zoneSearch.value = '';
      const fillZones = function (query) {
        const zones = root.YufaTimezone.searchTimeZones(query, LANGUAGE_LOCALES[languageSelect.value] || 'en', 500);
        const selected = zoneSelect.value || current.timezone;
        zoneSelect.replaceChildren();
        if (selected && !zones.some(function (item) { return item.id === selected; })) {
          zones.unshift({
            id: selected, city: selected.split('/').slice(-1)[0].replace(/_/g, ' '),
            offsetMinutes: root.YufaTimezone.getOffsetMinutes(Date.now(), selected),
            offsetLabel: root.YufaTimezone.formatOffset(root.YufaTimezone.getOffsetMinutes(Date.now(), selected)),
            label: selected
          });
        }
        zones.forEach(function (item) {
          zoneSelect.appendChild(makeOption(item.id, item.city + ' · ' + item.offsetLabel + ' · ' + item.id));
        });
        zoneSelect.value = selected;
        if (!zoneSelect.value && zones.length) zoneSelect.value = zones[0].id;
      };
      fillZones('');
      const setModeEnabled = function () {
        const manual = modeSelect.value === 'manual';
        zoneSearch.disabled = !manual;
        zoneSelect.disabled = !manual;
      };
      setModeEnabled();
      modeSelect.addEventListener('change', setModeEnabled);
      zoneSearch.addEventListener('input', function () { fillZones(zoneSearch.value); });
      const updatePreview = function () {
          const chosenZone = modeSelect.value === 'manual' ? zoneSelect.value : root.YufaTimezone.getDeviceTimeZone();
        const activeZone = root.YufaTimezone.isValidTimeZone(chosenZone) ? chosenZone : root.YufaTimezone.getDeviceTimeZone();
        const now = new Date();
        const clock = section.querySelector('#yufa-intl-timezone-clock');
        const offset = section.querySelector('#yufa-intl-timezone-offset');
        if (clock) clock.textContent = root.YufaTimezone.formatDateTime(now, activeZone, LANGUAGE_LOCALES[languageSelect.value], { dateStyle: 'full', timeStyle: 'medium' });
        if (offset) offset.textContent = activeZone + ' · ' + root.YufaTimezone.formatOffset(root.YufaTimezone.getOffsetMinutes(now, activeZone));
      };
      updatePreview();
      const previewTimer = root.setInterval(function () {
        if (!section.isConnected) { root.clearInterval(previewTimer); return; }
        updatePreview();
      }, 15000);
      const refreshLabels = function () {
        applyDataI18n(section);
        applyStaticLabels();
        exchangeControls?.setLocale(LANGUAGE_LOCALES[getLanguage()]);
      };
      languageSelect.addEventListener('change', function () {
        previewLanguage = safeLanguage(languageSelect.value);
        refreshLabels();
        applyDirection();
        fillZones(zoneSearch.value);
        updatePreview();
      });
      const reapply = function () {
        applyDirection();
        updatePreview();
      };
      root.addEventListener('yufa:internationalization-changed', reapply);
      saveButton.addEventListener('click', async function () {
        if (saveButton.disabled) return;
        const api = bridge();
        if (!api) {
          status.dataset.translationKey = 'saveFailed';
          status.textContent = translate('saveFailed');
          return;
        }
        const next = {
          language: safeLanguage(languageSelect.value),
          country: String(countryInput.value || '').trim().slice(0, 80),
          timezoneMode: modeSelect.value === 'manual' ? 'manual' : 'auto',
          timezone: root.YufaTimezone.isValidTimeZone(zoneSelect.value) ? zoneSelect.value : root.YufaTimezone.getDeviceTimeZone()
        };
        saveButton.disabled = true;
        saveButton.textContent = translate('saving');
        status.textContent = '';
        const patch = {
          settings: {
            internationalization: next,
            locale: LANGUAGE_LOCALES[next.language]
          },
          ui: { locale: LANGUAGE_LOCALES[next.language] }
        };
        const updated = api.updateState(patch, {
          persist: true, immediate: true, reason: 'international-preferences-updated'
        });
        if (!updated) {
          previewLanguage = null;
          applyDirection();
          status.dataset.translationKey = 'saveFailed';
          status.textContent = translate('saveFailed');
          saveButton.disabled = false;
          saveButton.textContent = translate('save');
          return;
        }
        previewLanguage = null;
        applyDirection();
        const cloudAvailable = root.YUFA_AUTH_SIGNED_IN === true && root.YUFA_CLOUD_CONNECTED === true &&
          root.YufaCloudAccount && typeof root.YufaCloudAccount.syncNow === 'function';
        if (cloudAvailable) {
          try {
            const syncResult = await root.YufaCloudAccount.syncNow();
            if (!syncResult || syncResult.ok !== true) throw new Error('CLOUD_SYNC_UNCONFIRMED');
            const verified = await verifyCloudPreferences(next);
            if (!verified) throw new Error('CLOUD_READBACK_MISMATCH');
            status.dataset.translationKey = 'saved';
            status.textContent = translate('saved');
          } catch (_) {
            status.dataset.translationKey = 'localSaved';
            status.dataset.translationKey = 'localSaved';
          status.textContent = translate('localSaved');
          }
        } else {
          status.textContent = translate('localSaved');
        }
        saveButton.disabled = false;
        saveButton.textContent = translate('save');
        root.dispatchEvent(new CustomEvent('yufa:international-preferences-saved', { detail: next }));
        fillZones(zoneSearch.value);
        updatePreview();
      });
      exchangeControls = mountExchangePanel(section, Object.assign({}, current, {
        baseCurrency: 'IDR',
        wealthCurrency: 'USD'
      }));
      refreshLabels();
      root.YufaInternationalizationSection = section;
    }
  }

  function onStateChange() {
    applyDirection();
    const section = root.document && root.document.getElementById('yufa-intl-settings-section');
    if (section) {
      const saveStatus = section.querySelector('#yufa-intl-settings-status');
      const language = section.querySelector('#yufa-intl-language');
      if (language && language.value !== getLanguage()) language.value = getLanguage();
      if (saveStatus && root.YUFA_CLOUD_CONNECTED !== true &&
          root.YUFA_AUTH_SIGNED_IN === true) saveStatus.textContent = translate('localSaved');
    }
  }

  function mount() {
    applyDirection();
    mountSettingsSection();
  }

  const api = Object.freeze({
    getLanguage: getLanguage,
    getLocale: getLocale,
    getTimeZone: getTimeZone,
    getPreferences: readPreferences,
    t: translate,
    formatDate: formatDate,
    formatDateTime: formatDateTime,
    formatTime: formatTime,
    apply: applyDirection,
    mount: mount
  });
  root.YufaInternationalization = api;

  if (root.document) {
    const start = function () {
      mount();
      const main = root.document.getElementById('app-main');
      if (main && typeof MutationObserver === 'function') {
        const observer = new MutationObserver(function () {
          if (root.document.getElementById('yufa-profile-security-account')) mountSettingsSection();
        });
        observer.observe(main, { childList: true, subtree: true });
      }
      const apiBridge = bridge();
      if (apiBridge && typeof apiBridge.subscribe === 'function') {
        apiBridge.subscribe(onStateChange, { immediate: true });
      }
      root.addEventListener('yufa:cloud-connection-state', onStateChange);
      root.addEventListener('yufa:supabase-sdk-ready', onStateChange);
    };
    if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', start, { once: true });
    else start();
  }
})(typeof window !== 'undefined' ? window : globalThis);
