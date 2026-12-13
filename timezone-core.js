(function (root) {
  'use strict';

  const FALLBACK_ZONES = Object.freeze([
    'Africa/Abidjan', 'Africa/Accra', 'Africa/Addis_Ababa', 'Africa/Algiers', 'Africa/Asmera',
    'Africa/Bamako', 'Africa/Bangui', 'Africa/Banjul', 'Africa/Bissau', 'Africa/Blantyre',
    'Africa/Brazzaville', 'Africa/Bujumbura', 'Africa/Cairo', 'Africa/Casablanca', 'Africa/Ceuta',
    'Africa/Conakry', 'Africa/Dakar', 'Africa/Dar_es_Salaam', 'Africa/Djibouti', 'Africa/Douala',
    'Africa/El_Aaiun', 'Africa/Freetown', 'Africa/Gaborone', 'Africa/Harare', 'Africa/Johannesburg',
    'Africa/Juba', 'Africa/Kampala', 'Africa/Khartoum', 'Africa/Kigali', 'Africa/Kinshasa',
    'Africa/Lagos', 'Africa/Libreville', 'Africa/Lome', 'Africa/Luanda', 'Africa/Lubumbashi',
    'Africa/Lusaka', 'Africa/Malabo', 'Africa/Maputo', 'Africa/Maseru', 'Africa/Mbabane',
    'Africa/Mogadishu', 'Africa/Monrovia', 'Africa/Nairobi', 'Africa/Ndjamena', 'Africa/Niamey',
    'Africa/Nouakchott', 'Africa/Ouagadougou', 'Africa/Porto-Novo', 'Africa/Sao_Tome', 'Africa/Tripoli',
    'Africa/Tunis', 'Africa/Windhoek', 'America/Adak', 'America/Anchorage', 'America/Anguilla',
    'America/Antigua', 'America/Araguaina', 'America/Argentina/La_Rioja', 'America/Argentina/Rio_Gallegos', 'America/Argentina/Salta',
    'America/Argentina/San_Juan', 'America/Argentina/San_Luis', 'America/Argentina/Tucuman', 'America/Argentina/Ushuaia', 'America/Aruba',
    'America/Asuncion', 'America/Bahia', 'America/Bahia_Banderas', 'America/Barbados', 'America/Belem',
    'America/Belize', 'America/Blanc-Sablon', 'America/Boa_Vista', 'America/Bogota', 'America/Boise',
    'America/Buenos_Aires', 'America/Cambridge_Bay', 'America/Campo_Grande', 'America/Cancun', 'America/Caracas',
    'America/Catamarca', 'America/Cayenne', 'America/Cayman', 'America/Chicago', 'America/Chihuahua',
    'America/Ciudad_Juarez', 'America/Coral_Harbour', 'America/Cordoba', 'America/Costa_Rica', 'America/Coyhaique',
    'America/Creston', 'America/Cuiaba', 'America/Curacao', 'America/Danmarkshavn', 'America/Dawson',
    'America/Dawson_Creek', 'America/Denver', 'America/Detroit', 'America/Dominica', 'America/Edmonton',
    'America/Eirunepe', 'America/El_Salvador', 'America/Fort_Nelson', 'America/Fortaleza', 'America/Glace_Bay',
    'America/Godthab', 'America/Goose_Bay', 'America/Grand_Turk', 'America/Grenada', 'America/Guadeloupe',
    'America/Guatemala', 'America/Guayaquil', 'America/Guyana', 'America/Halifax', 'America/Havana',
    'America/Hermosillo', 'America/Indiana/Knox', 'America/Indiana/Marengo', 'America/Indiana/Petersburg', 'America/Indiana/Tell_City',
    'America/Indiana/Vevay', 'America/Indiana/Vincennes', 'America/Indiana/Winamac', 'America/Indianapolis', 'America/Inuvik',
    'America/Iqaluit', 'America/Jamaica', 'America/Jujuy', 'America/Juneau', 'America/Kentucky/Monticello',
    'America/Kralendijk', 'America/La_Paz', 'America/Lima', 'America/Los_Angeles', 'America/Louisville',
    'America/Lower_Princes', 'America/Maceio', 'America/Managua', 'America/Manaus', 'America/Marigot',
    'America/Martinique', 'America/Matamoros', 'America/Mazatlan', 'America/Mendoza', 'America/Menominee',
    'America/Merida', 'America/Metlakatla', 'America/Mexico_City', 'America/Miquelon', 'America/Moncton',
    'America/Monterrey', 'America/Montevideo', 'America/Montserrat', 'America/Nassau', 'America/New_York',
    'America/Nome', 'America/Noronha', 'America/North_Dakota/Beulah', 'America/North_Dakota/Center', 'America/North_Dakota/New_Salem',
    'America/Ojinaga', 'America/Panama', 'America/Paramaribo', 'America/Phoenix', 'America/Port-au-Prince',
    'America/Port_of_Spain', 'America/Porto_Velho', 'America/Puerto_Rico', 'America/Punta_Arenas', 'America/Rankin_Inlet',
    'America/Recife', 'America/Regina', 'America/Resolute', 'America/Rio_Branco', 'America/Santarem',
    'America/Santiago', 'America/Santo_Domingo', 'America/Sao_Paulo', 'America/Scoresbysund', 'America/Sitka',
    'America/St_Barthelemy', 'America/St_Johns', 'America/St_Kitts', 'America/St_Lucia', 'America/St_Thomas',
    'America/St_Vincent', 'America/Swift_Current', 'America/Tegucigalpa', 'America/Thule', 'America/Tijuana',
    'America/Toronto', 'America/Tortola', 'America/Vancouver', 'America/Whitehorse', 'America/Winnipeg',
    'America/Yakutat', 'Antarctica/Casey', 'Antarctica/Davis', 'Antarctica/DumontDUrville', 'Antarctica/Macquarie',
    'Antarctica/Mawson', 'Antarctica/McMurdo', 'Antarctica/Palmer', 'Antarctica/Rothera', 'Antarctica/Syowa',
    'Antarctica/Troll', 'Antarctica/Vostok', 'Arctic/Longyearbyen', 'Asia/Aden', 'Asia/Almaty',
    'Asia/Amman', 'Asia/Anadyr', 'Asia/Aqtau', 'Asia/Aqtobe', 'Asia/Ashgabat',
    'Asia/Atyrau', 'Asia/Baghdad', 'Asia/Bahrain', 'Asia/Baku', 'Asia/Bangkok',
    'Asia/Barnaul', 'Asia/Beirut', 'Asia/Bishkek', 'Asia/Brunei', 'Asia/Calcutta',
    'Asia/Chita', 'Asia/Colombo', 'Asia/Damascus', 'Asia/Dhaka', 'Asia/Dili',
    'Asia/Dubai', 'Asia/Dushanbe', 'Asia/Famagusta', 'Asia/Gaza', 'Asia/Hebron',
    'Asia/Hong_Kong', 'Asia/Hovd', 'Asia/Irkutsk', 'Asia/Jakarta', 'Asia/Jayapura',
    'Asia/Jerusalem', 'Asia/Kabul', 'Asia/Kamchatka', 'Asia/Karachi', 'Asia/Kathmandu',
    'Asia/Katmandu', 'Asia/Khandyga', 'Asia/Kolkata', 'Asia/Krasnoyarsk', 'Asia/Kuala_Lumpur',
    'Asia/Kuching', 'Asia/Kuwait', 'Asia/Macau', 'Asia/Magadan', 'Asia/Makassar',
    'Asia/Manila', 'Asia/Muscat', 'Asia/Nicosia', 'Asia/Novokuznetsk', 'Asia/Novosibirsk',
    'Asia/Omsk', 'Asia/Oral', 'Asia/Phnom_Penh', 'Asia/Pontianak', 'Asia/Pyongyang',
    'Asia/Qatar', 'Asia/Qostanay', 'Asia/Qyzylorda', 'Asia/Rangoon', 'Asia/Riyadh',
    'Asia/Saigon', 'Asia/Sakhalin', 'Asia/Samarkand', 'Asia/Seoul', 'Asia/Shanghai',
    'Asia/Singapore', 'Asia/Srednekolymsk', 'Asia/Taipei', 'Asia/Tashkent', 'Asia/Tbilisi',
    'Asia/Tehran', 'Asia/Thimphu', 'Asia/Tokyo', 'Asia/Tomsk', 'Asia/Ulaanbaatar',
    'Asia/Urumqi', 'Asia/Ust-Nera', 'Asia/Vientiane', 'Asia/Vladivostok', 'Asia/Yakutsk',
    'Asia/Yekaterinburg', 'Asia/Yerevan', 'Atlantic/Azores', 'Atlantic/Bermuda', 'Atlantic/Canary',
    'Atlantic/Cape_Verde', 'Atlantic/Faeroe', 'Atlantic/Madeira', 'Atlantic/Reykjavik', 'Atlantic/South_Georgia',
    'Atlantic/St_Helena', 'Atlantic/Stanley', 'Australia/Adelaide', 'Australia/Brisbane', 'Australia/Broken_Hill',
    'Australia/Darwin', 'Australia/Eucla', 'Australia/Hobart', 'Australia/Lindeman', 'Australia/Lord_Howe',
    'Australia/Melbourne', 'Australia/Perth', 'Australia/Sydney', 'Europe/Amsterdam', 'Europe/Andorra',
    'Europe/Astrakhan', 'Europe/Athens', 'Europe/Belgrade', 'Europe/Berlin', 'Europe/Bratislava',
    'Europe/Brussels', 'Europe/Bucharest', 'Europe/Budapest', 'Europe/Busingen', 'Europe/Chisinau',
    'Europe/Copenhagen', 'Europe/Dublin', 'Europe/Gibraltar', 'Europe/Guernsey', 'Europe/Helsinki',
    'Europe/Isle_of_Man', 'Europe/Istanbul', 'Europe/Jersey', 'Europe/Kaliningrad', 'Europe/Kiev',
    'Europe/Kirov', 'Europe/Lisbon', 'Europe/Ljubljana', 'Europe/London', 'Europe/Luxembourg',
    'Europe/Madrid', 'Europe/Malta', 'Europe/Mariehamn', 'Europe/Minsk', 'Europe/Monaco',
    'Europe/Moscow', 'Europe/Oslo', 'Europe/Paris', 'Europe/Podgorica', 'Europe/Prague',
    'Europe/Riga', 'Europe/Rome', 'Europe/Samara', 'Europe/San_Marino', 'Europe/Sarajevo',
    'Europe/Saratov', 'Europe/Simferopol', 'Europe/Skopje', 'Europe/Sofia', 'Europe/Stockholm',
    'Europe/Tallinn', 'Europe/Tirane', 'Europe/Ulyanovsk', 'Europe/Vaduz', 'Europe/Vatican',
    'Europe/Vienna', 'Europe/Vilnius', 'Europe/Volgograd', 'Europe/Warsaw', 'Europe/Zagreb',
    'Europe/Zurich', 'Indian/Antananarivo', 'Indian/Chagos', 'Indian/Christmas', 'Indian/Cocos',
    'Indian/Comoro', 'Indian/Kerguelen', 'Indian/Mahe', 'Indian/Maldives', 'Indian/Mauritius',
    'Indian/Mayotte', 'Indian/Reunion', 'Pacific/Apia', 'Pacific/Auckland', 'Pacific/Bougainville',
    'Pacific/Chatham', 'Pacific/Easter', 'Pacific/Efate', 'Pacific/Enderbury', 'Pacific/Fakaofo',
    'Pacific/Fiji', 'Pacific/Funafuti', 'Pacific/Galapagos', 'Pacific/Gambier', 'Pacific/Guadalcanal',
    'Pacific/Guam', 'Pacific/Honolulu', 'Pacific/Kiritimati', 'Pacific/Kosrae', 'Pacific/Kwajalein',
    'Pacific/Majuro', 'Pacific/Marquesas', 'Pacific/Midway', 'Pacific/Nauru', 'Pacific/Niue',
    'Pacific/Norfolk', 'Pacific/Noumea', 'Pacific/Pago_Pago', 'Pacific/Palau', 'Pacific/Pitcairn',
    'Pacific/Ponape', 'Pacific/Port_Moresby', 'Pacific/Rarotonga', 'Pacific/Saipan', 'Pacific/Tahiti',
    'Pacific/Tarawa', 'Pacific/Tongatapu', 'Pacific/Truk', 'Pacific/Wake', 'Pacific/Wallis',
    'UTC'
  ]);
  const TIME_ZONE_SEARCH_ALIASES = Object.freeze({
    'Africa/Cairo': Object.freeze(['Cairo', 'Kairo', 'Egypt', 'Mesir', 'القاهرة', 'مصر']),
    'Africa/Casablanca': Object.freeze(['Casablanca', 'Morocco', 'Maroko', 'المغرب', 'الدار البيضاء']),
    'Asia/Jakarta': Object.freeze(['Jakarta', 'Indonesia', 'إندونيسيا', 'جاكرتا']),
    'Asia/Beirut': Object.freeze(['Beirut', 'Lebanon', 'Libanon', 'لبنان', 'بيروت']),
    'Europe/London': Object.freeze(['London', 'United Kingdom', 'UK', 'Britain', 'Inggris', 'المملكة المتحدة', 'لندن']),
    'America/New_York': Object.freeze(['New York', 'United States', 'USA', 'US', 'Amerika Serikat', 'الولايات المتحدة'])
  });

  function normalizeSearchText(value, locale) {
    return String(value || '').normalize('NFKC').trim().toLocaleLowerCase(locale || 'en').replace(/[_\s]+/g, ' ');
  }

  let zoneCache = null;
  const formatterCache = new Map();

  function getTimeZones() {
    if (zoneCache) return zoneCache.slice();
    let values = [];
    try {
      if (typeof Intl.supportedValuesOf === 'function') values = Intl.supportedValuesOf('timeZone');
    } catch (_) {}
    const set = new Set(['UTC'].concat(values.length ? values : FALLBACK_ZONES));
    FALLBACK_ZONES.forEach(function (zone) { set.add(zone); });
    zoneCache = Array.from(set).sort();
    return zoneCache.slice();
  }

  function isValidTimeZone(value) {
    const zone = String(value || '').trim();
    if (!zone) return false;
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: zone }).format(0);
      return true;
    } catch (_) {
      return false;
    }
  }

  function getDeviceTimeZone() {
    try {
      const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      return isValidTimeZone(zone) ? zone : 'UTC';
    } catch (_) {
      return 'UTC';
    }
  }

  function resolveTimeZone(preferences) {
    const prefs = preferences || {};
    if (prefs.timezoneMode === 'manual' && isValidTimeZone(prefs.timezone)) return String(prefs.timezone);
    return getDeviceTimeZone();
  }

  function formatter(locale, timeZone, options) {
    const opts = Object.assign({}, options || {}, { timeZone: timeZone || 'UTC', numberingSystem: 'latn' });
    const key = String(locale || 'en') + '|' + String(timeZone || 'UTC') + '|' + JSON.stringify(opts);
    if (!formatterCache.has(key)) formatterCache.set(key, new Intl.DateTimeFormat(locale || 'en', opts));
    return formatterCache.get(key);
  }

  function getZonedParts(value, timeZone) {
    const instant = value instanceof Date ? value : new Date(value);
    if (!Number.isFinite(instant.getTime()) || !isValidTimeZone(timeZone)) return null;
    const parts = formatter('en-CA', timeZone, {
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
      hourCycle: 'h23'
    }).formatToParts(instant);
    const values = Object.fromEntries(parts.map(function (part) { return [part.type, part.value]; }));
    return {
      year: Number(values.year), month: Number(values.month), day: Number(values.day),
      hour: Number(values.hour), minute: Number(values.minute), second: Number(values.second)
    };
  }

  function getOffsetMinutes(value, timeZone) {
    const instant = value instanceof Date ? value : new Date(value);
    const parts = getZonedParts(instant, timeZone);
    if (!parts) return null;
    const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
    return Math.round((asUtc - Math.floor(instant.getTime() / 1000) * 1000) / 60000);
  }

  function formatOffset(offsetMinutes, locale) {
    if (!Number.isFinite(offsetMinutes)) return 'UTC';
    if (offsetMinutes === 0) return 'UTC±00:00';
    const sign = offsetMinutes < 0 ? '−' : '+';
    const absolute = Math.abs(offsetMinutes);
    const hours = String(Math.floor(absolute / 60)).padStart(2, '0');
    const minutes = String(absolute % 60).padStart(2, '0');
    return 'UTC' + sign + hours + ':' + minutes;
  }

  function getZonedDateKey(value, timeZone) {
    const parts = getZonedParts(value, timeZone || getDeviceTimeZone());
    if (!parts) return null;
    return String(parts.year).padStart(4, '0') + '-' +
      String(parts.month).padStart(2, '0') + '-' + String(parts.day).padStart(2, '0');
  }

  function localDateTimeToEpoch(date, time, timeZone, options) {
    const zone = String(timeZone || '');
    if (!isValidTimeZone(zone)) return { ok: false, code: 'INVALID_TIME_ZONE' };
    const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(date || ''));
    const tm = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(String(time || ''));
    if (!dm || !tm) return { ok: false, code: 'INVALID_LOCAL_DATE_TIME' };
    const target = {
      year: Number(dm[1]), month: Number(dm[2]), day: Number(dm[3]),
      hour: Number(tm[1]), minute: Number(tm[2]), second: Number(tm[3] || 0)
    };
    if (target.month < 1 || target.month > 12 || target.hour > 23 || target.minute > 59 || target.second > 59) {
      return { ok: false, code: 'INVALID_LOCAL_DATE_TIME' };
    }
    const validCalendarDay = new Date(Date.UTC(target.year, target.month - 1, target.day));
    if (validCalendarDay.getUTCFullYear() !== target.year ||
        validCalendarDay.getUTCMonth() + 1 !== target.month ||
        validCalendarDay.getUTCDate() !== target.day) return { ok: false, code: 'INVALID_LOCAL_DATE_TIME' };

    const wallClockAsUtc = Date.UTC(target.year, target.month - 1, target.day, target.hour, target.minute, target.second);
    const offsets = new Set();
    for (const deltaHours of [-36, -24, -12, 0, 12, 24, 36]) {
      const offset = getOffsetMinutes(wallClockAsUtc + deltaHours * 3600000, zone);
      if (Number.isFinite(offset)) offsets.add(offset);
    }
    const candidates = [];
    for (const offset of offsets) {
      const instant = wallClockAsUtc - offset * 60000;
      const actual = getZonedParts(instant, zone);
      if (actual && Object.keys(target).every(function (key) { return actual[key] === target[key]; })) {
        if (!candidates.includes(instant)) candidates.push(instant);
      }
    }
    candidates.sort(function (a, b) { return a - b; });
    if (!candidates.length) return { ok: false, code: 'NONEXISTENT_LOCAL_TIME' };
    const disambiguation = options && options.disambiguation || 'earlier';
    const selected = disambiguation === 'later' ? candidates[candidates.length - 1] : candidates[0];
    return {
      ok: true,
      epochMs: selected,
      instant: new Date(selected).toISOString(),
      ambiguous: candidates.length > 1,
      disambiguation: candidates.length > 1 ? disambiguation : 'exact',
      timeZone: zone
    };
  }

  function getZonedNoon(year, monthIndex, day, timeZone) {
    const date = String(year).padStart(4, '0') + '-' + String(monthIndex + 1).padStart(2, '0') + '-' + String(day).padStart(2, '0');
    const result = localDateTimeToEpoch(date, '12:00', timeZone || getDeviceTimeZone());
    return result.ok ? new Date(result.epochMs) : new Date(Date.UTC(year, monthIndex, day, 12));
  }

  function searchTimeZones(query, locale, limit) {
    const needle = normalizeSearchText(query, locale);
    const maximum = Number.isInteger(limit) && limit > 0 ? Math.min(limit, 500) : 500;
    const now = Date.now();
    return getTimeZones().map(function (zone) {
      const offset = getOffsetMinutes(now, zone);
      const city = zone.split('/').slice(-1)[0].replace(/_/g, ' ');
      const aliases = TIME_ZONE_SEARCH_ALIASES[zone] || [];
      const label = city + ' (' + formatOffset(offset) + ')';
      return { id: zone, city: city, aliases: aliases.slice(), offsetMinutes: offset, offsetLabel: formatOffset(offset), label: label };
    }).filter(function (item) {
      if (!needle) return true;
      const terms = [item.id, item.city, item.offsetLabel].concat(item.aliases);
      return terms.some(function (term) { return normalizeSearchText(term, locale).includes(needle); });
    }).sort(function (a, b) {
      if (!needle) return a.id.localeCompare(b.id);
      const exactMatch = function (item) {
        return [item.id, item.city].concat(item.aliases)
          .some(function (term) { return normalizeSearchText(term, locale) === needle; }) ? 0 : 1;
      };
      return exactMatch(a) - exactMatch(b) || a.id.localeCompare(b.id);
    }).slice(0, maximum);
  }

  const api = Object.freeze({
    getTimeZones: getTimeZones,
    isValidTimeZone: isValidTimeZone,
    getDeviceTimeZone: getDeviceTimeZone,
    resolveTimeZone: resolveTimeZone,
    getZonedParts: getZonedParts,
    getOffsetMinutes: getOffsetMinutes,
    formatOffset: formatOffset,
    getZonedDateKey: getZonedDateKey,
    localDateTimeToEpoch: localDateTimeToEpoch,
    getZonedNoon: getZonedNoon,
    searchTimeZones: searchTimeZones,
    formatDateTime: function (value, zone, locale, options) {
      if (!isValidTimeZone(zone)) return '—';
      return formatter(locale || 'en', zone, options || { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
    },
    formatTime: function (value, zone, locale) {
      if (!isValidTimeZone(zone)) return '—';
      return formatter(locale || 'en', zone, { hour: '2-digit', minute: '2-digit' }).format(new Date(value));
    }
  });
  root.YufaTimezone = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
