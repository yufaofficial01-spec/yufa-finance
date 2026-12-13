(function () {
  'use strict';
  const MONTHS = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
  const MONTHS_SHORT = ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];
  const WEEKDAYS = ['Sen','Sel','Rab','Kam','Jum','Sab','Min'];
  const FALLBACK_CALENDAR_NAMES = Object.freeze({
    id: Object.freeze({
      months:['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'],
      monthsShort:['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'],
      weekdays:['Sen','Sel','Rab','Kam','Jum','Sab','Min']
    }),
    en: Object.freeze({
      months:['January','February','March','April','May','June','July','August','September','October','November','December'],
      monthsShort:['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'],
      weekdays:['Mon','Tue','Wed','Thu','Fri','Sat','Sun']
    }),
    ar: Object.freeze({
      months:['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'],
      monthsShort:['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'],
      weekdays:['الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت','الأحد']
    })
  });
  function fallbackCalendarNames() {
    return FALLBACK_CALENDAR_NAMES[getActiveLanguage()] || FALLBACK_CALENDAR_NAMES.id;
  }
  const PASARAN = ['Pahing','Pon','Wage','Kliwon','Legi'];
  const PASARAN_ANCHOR = Date.UTC(2026, 11, 1);
  const HIJRI_MONTH_NAMES = Object.freeze({
    id: ['Muharam','Safar','Rabiul Awal','Rabiul Akhir','Jumadil Awal','Jumadil Akhirah','Rajab','Syakban','Ramadan','Syawal','Zulkaidah','Zulhijah'],
    en: ['Muharram','Safar','Rabi al-Awwal','Rabi al-Thani','Jumada al-Awwal','Jumada al-Thani','Rajab','Sha’ban','Ramadan','Shawwal','Dhu al-Qi’dah','Dhu al-Hijjah'],
    ar: ['محرم','صفر','ربيع الأول','ربيع الآخر','جمادى الأولى','جمادى الآخرة','رجب','شعبان','رمضان','شوال','ذو القعدة','ذو الحجة']
  });
  let hijriFormatterCache = new Map();
  let lastRenderRoot = null;
  let lastRenderTimeZone = '';

  function getActiveTimeZone() {
    try {
      const preferred = window.YufaInternationalization?.getTimeZone?.();
      if (preferred && window.YufaTimezone?.isValidTimeZone?.(preferred)) return preferred;
      const device = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (device && window.YufaTimezone?.isValidTimeZone?.(device)) return device;
    } catch (_) {}
    return 'UTC';
  }
  function getActiveLocale() {
    try { return window.YufaInternationalization?.getLocale?.() || 'id-ID'; }
    catch (_) { return 'id-ID'; }
  }
  function getActiveLanguage() {
    try { return window.YufaInternationalization?.getLanguage?.() || 'id'; }
    catch (_) { return 'id'; }
  }
  function getTodayDateKey() {
    try {
      const key = window.YufaTimezone?.getZonedDateKey?.(new Date(), getActiveTimeZone());
      if (key) return key;
    } catch (_) {}
    return localDateKey(new Date());
  }
  function getHijriFormatters() {
    const timeZone = getActiveTimeZone();
    const language = getActiveLanguage();
    const cacheKey = language + '|' + timeZone;
    if (hijriFormatterCache.has(cacheKey)) return hijriFormatterCache.get(cacheKey);
    const locale = language === 'ar' ? 'ar-u-ca-islamic-umalqura'
      : language === 'en' ? 'en-US-u-ca-islamic-umalqura'
        : 'id-ID-u-ca-islamic-umalqura';
    let longFormatter = null, numericFormatter = null;
    try {
      longFormatter = new Intl.DateTimeFormat(locale, {
        day:'numeric', month:'long', year:'numeric', timeZone:timeZone, numberingSystem:'latn'
      });
      numericFormatter = new Intl.DateTimeFormat('en-US-u-ca-islamic-umalqura', {
        day:'numeric', month:'numeric', year:'numeric', timeZone:timeZone, numberingSystem:'latn'
      });
    } catch (_) {}
    const value = { long:longFormatter, numeric:numericFormatter, locale:locale, timeZone:timeZone };
    hijriFormatterCache.set(cacheKey, value);
    if (hijriFormatterCache.size > 12) hijriFormatterCache = new Map([[cacheKey, value]]);
    return value;
  }

  let viewDate = fromKey(getTodayDateKey());
  let selectedDate = getTodayDateKey();
  let activeTab = 'agenda';
  let editingId = null;

  function localDateKey(d) { return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-'); }
  function fromKey(key) { const m=String(key||'').match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? new Date(Number(m[1]),Number(m[2])-1,Number(m[3])) : new Date(); }
  function esc(s) { return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
  const appGetState = typeof window.YUFA_INTL_BRIDGE?.getState === 'function'
    ? window.YUFA_INTL_BRIDGE.getState.bind(window.YUFA_INTL_BRIDGE)
    : typeof window.getState === 'function' ? window.getState.bind(window) : null;
  const appUpdateState = typeof window.YUFA_INTL_BRIDGE?.updateState === 'function'
    ? window.YUFA_INTL_BRIDGE.updateState.bind(window.YUFA_INTL_BRIDGE)
    : typeof window.updateState === 'function' ? window.updateState.bind(window) : null;
  function getState() { return appGetState ? appGetState() : {}; }
  function saveState(patch) {
    if (!appUpdateState) return false;
    return Boolean(appUpdateState(patch,{persist:true,immediate:true,reason:'calendar-update'}));
  }
  function hijriParts(d) {
    const formatters = getHijriFormatters();
    if (!formatters.long || !(d instanceof Date) || !Number.isFinite(d.getTime())) return null;
    try {
      // Treat the selected day as a wall-calendar date in the active IANA zone.
      // Noon avoids midnight boundary drift, including UTC+14 and UTC-12 zones.
      const stableDate = window.YufaTimezone?.getZonedNoon
        ? window.YufaTimezone.getZonedNoon(d.getFullYear(), d.getMonth(), d.getDate(), formatters.timeZone)
        : new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), 12));
      const parts = formatters.long.formatToParts(stableDate);
      const numericParts = formatters.numeric?.formatToParts(stableDate) || [];
      const get = (source,type) => source.find(p=>p.type===type)?.value || '';
      const day = Number(get(parts,'day'));
      const year = get(parts,'year');
      const monthNumber = Number(get(numericParts,'month'));
      const monthNames = HIJRI_MONTH_NAMES[getActiveLanguage()] || HIJRI_MONTH_NAMES.id;
      const month = monthNames[monthNumber - 1] || get(parts,'month');
      return { day, month, monthNumber, year, label:formatters.long.format(stableDate) };
    } catch (_) { return null; }
  }
  function hijriMonthSpan(year, monthIndex) {
    const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
    const seen = new Map();
    for (let day = 1; day <= daysInMonth; day += 1) {
      const parts = hijriParts(new Date(year, monthIndex, day));
      if (!parts || !parts.month || !parts.year) continue;
      const key = String(parts.year) + '|' + String(parts.month).toLocaleLowerCase('id-ID');
      if (!seen.has(key)) seen.set(key, { month:parts.month, year:parts.year });
    }
    const months = [...seen.values()];
    if (!months.length) return { months:[], label:'Hijriah tidak tersedia' };
    const label = months.length === 1
      ? months[0].month + ' ' + months[0].year + ' H'
      : months.every(item => item.year === months[0].year)
        ? months.map(item => item.month).join(' – ') + ' ' + months[0].year + ' H'
        : months.map(item => item.month + ' ' + item.year + ' H').join(' – ');
    return { months, label };
  }
  function pasaran(d) {
    const days = Math.round((Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())-PASARAN_ANCHOR)/86400000);
    return PASARAN[(days%5+5)%5];
  }
  function fixedEvents(year) {
    const rows = [
      ['01-01','Tahun Baru Masehi','Nasional'],['01-25','Hari Gizi Nasional','Nasional'],
      ['02-09','Hari Pers Nasional','Nasional'],['02-21','Hari Bahasa Ibu Internasional','Internasional'],
      ['03-08','Hari Perempuan Internasional','Internasional'],['03-20','Hari Kebahagiaan Internasional','Internasional'],
      ['03-21','Hari Hutan Sedunia','Internasional'],['03-22','Hari Air Sedunia','Internasional'],
      ['04-21','Hari Kartini','Nasional'],['04-22','Hari Bumi','Internasional'],['04-23','Hari Buku Sedunia','Internasional'],
      ['05-01','Hari Buruh Internasional','Nasional'],['05-02','Hari Pendidikan Nasional','Nasional'],
      ['05-20','Hari Kebangkitan Nasional','Nasional'],['05-21','Hari Dialog dan Keberagaman Budaya','Internasional'],
      ['06-01','Hari Lahir Pancasila','Nasional'],['06-05','Hari Lingkungan Hidup Sedunia','Internasional'],
      ['06-08','Hari Laut Sedunia','Internasional'],['06-17','Hari Penanggulangan Degradasi Lahan','Internasional'],
      ['07-23','Hari Anak Nasional','Nasional'],['08-10','Hari Veteran Nasional','Nasional'],
      ['08-14','Hari Pramuka','Nasional'],['08-17','Hari Kemerdekaan Republik Indonesia','Nasional'],
      ['08-18','Hari Konstitusi Republik Indonesia','Nasional'],['09-08','Hari Aksara Internasional','Internasional'],
      ['09-21','Hari Perdamaian Internasional','Internasional'],['10-01','Hari Kesaktian Pancasila','Nasional'],
      ['10-02','Hari Batik Nasional','Nasional'],['10-05','Hari Tentara Nasional Indonesia','Nasional'],
      ['10-22','Hari Santri Nasional','Nasional'],['10-28','Hari Sumpah Pemuda','Nasional'],
      ['11-10','Hari Pahlawan','Nasional'],['11-12','Hari Ayah Nasional','Nasional'],
      ['11-25','Hari Guru Nasional','Nasional'],['12-01','Hari AIDS Sedunia','Internasional'],
      ['12-10','Hari Hak Asasi Manusia','Internasional'],['12-22','Hari Ibu','Nasional'],
      ['12-25','Hari Natal','Nasional']
    ];
    return rows.map(([md,title,category])=>({date:year+'-'+md,title,category,source:'Kalender peringatan tahunan'}));
  }
  function nthWeekday(year,month,weekday,nth) {
    const first=new Date(year,month-1,1), offset=(weekday-first.getDay()+7)%7;
    return localDateKey(new Date(year,month-1,1+offset+(nth-1)*7));
  }
  function floatingEvents(year) {
    return [
      {date:nthWeekday(year,5,0,2),title:'Hari Ibu Internasional',category:'Internasional',source:'Peringatan tahunan'},
      {date:nthWeekday(year,6,0,3),title:'Hari Ayah Internasional',category:'Internasional',source:'Peringatan tahunan'}
    ];
  }
  function hijriEvents(d) {
    const p=hijriParts(d); if(!p) return [];
    const month=String(p.month).toLowerCase().replace(/[^a-z]/g,'');
    const day=p.day;
    const rules=[
      [/muharram/,1,'Tahun Baru Islam'],[/muharram/,10,'Hari Asyura'],
      [/rabiulawal|rabiulawwal|rabi.*awal/,12,'Maulid Nabi Muhammad SAW'],
      [/rajab/,27,'Isra Mikraj'],[/syaban|sya.?ban/,15,'Nisfu Syakban'],
      [/ramadan|ramadhan/,1,'Awal Ramadan'],[/ramadan|ramadhan/,17,'Nuzulul Quran'],
      [/syawal|shawwal/,1,'Idulfitri'],[/zulhijah|dzulhijjah/,10,'Iduladha']
    ];
    return rules.filter(([re,n])=>re.test(month)&&day===n).map(([, ,title])=>({date:localDateKey(d),title,category:'Islam',source:'Tanggal Hijriah perkiraan'}));
  }
  function eventsForDate(d) {
    const key=localDateKey(d), year=d.getFullYear();
    return [...fixedEvents(year),...floatingEvents(year),...hijriEvents(d)].filter(e=>e.date===key);
  }
  function formatEventDate(dateKey) {
    const date = fromKey(dateKey);
    const stable = new Date(Date.UTC(date.getFullYear(),date.getMonth(),date.getDate(),12));
    try {
      return new Intl.DateTimeFormat(getActiveLocale(), {
        day:'numeric', month:'long', timeZone:'UTC', numberingSystem:'latn'
      }).format(stable);
    } catch (_) {
      return date.getDate()+' '+fallbackCalendarNames().months[date.getMonth()];
    }
  }
  function formatShort(d) {
    try {
      const stable = new Date(Date.UTC(d.getFullYear(),d.getMonth(),d.getDate(),12));
      return new Intl.DateTimeFormat(getActiveLocale(), { day:'numeric', month:'short', year:'numeric', timeZone:'UTC', numberingSystem:'latn' }).format(stable);
    } catch (_) { const names=fallbackCalendarNames(); return d.getDate()+' '+names.monthsShort[d.getMonth()]+' '+d.getFullYear(); }
  }
  function calendarMessage(key, fallback) {
    const translator = window.YufaInternationalization;
    const value = translator && typeof translator.t === 'function' ? translator.t(key) : '';
    return typeof value === 'string' && value !== key ? value : fallback;
  }
  function formatAgendaNotification(action, agenda) {
    const row = agenda && typeof agenda === 'object' ? agenda : {};
    const title = String(row.title || calendarMessage('defaultAgenda', 'Agenda'));
    const dateLabel = /^\d{4}-\d{2}-\d{2}$/.test(String(row.date || ''))
      ? formatShort(fromKey(row.date))
      : '';
    const timeLabel = row.time
      ? ' ' + calendarMessage('atTime', 'pukul') + ' ' + String(row.time)
      : '';
    const dateSuffix = dateLabel ? ' · ' + dateLabel : '';
    if (action === 'deleted') {
      return calendarMessage('agendaDeleted', 'Agenda dihapus') + ': ' + title + dateSuffix + timeLabel;
    }
    const isUpdate = action === 'updated';
    const actionLabel = calendarMessage(isUpdate ? 'agendaUpdated' : 'agendaAdded', isUpdate ? 'Agenda diperbarui' : 'Agenda ditambahkan');
    return actionLabel + ': ' + title + dateSuffix + timeLabel + (row.note ? ' · ' + String(row.note) : '');
  }
  function agendaRows() { const s=getState(); return Array.isArray(s.calendarAgendas)?s.calendarAgendas:[]; }
  function render(root) {
    if(!root) return;
    lastRenderRoot = root;
    const activeZone = getActiveTimeZone();
    if (lastRenderTimeZone !== activeZone) {
      selectedDate = getTodayDateKey();
      viewDate = fromKey(selectedDate);
      editingId = null;
    }
    lastRenderTimeZone = activeZone;
    const todayDateKey = getTodayDateKey();
    const persistentMenuBack = root.querySelector('[data-yufa-menu-back]');
    const d=fromKey(selectedDate);
    const selectedHijri=hijriParts(d);
    const monthHijriSpan=hijriMonthSpan(viewDate.getFullYear(),viewDate.getMonth());
    const first=new Date(viewDate.getFullYear(),viewDate.getMonth(),1);
    const startOffset=(first.getDay()+6)%7;
    const gridStart=new Date(first.getFullYear(),first.getMonth(),1-startOffset);
    const agendas=agendaRows().filter(a=>a.date===selectedDate).sort((a,b)=>String(a.time||'').localeCompare(String(b.time||'')));
    const events=eventsForDate(d);
    const monthLabel=(()=>{try{return new Intl.DateTimeFormat(getActiveLocale(),{month:'long',year:'numeric',timeZone:'UTC',numberingSystem:'latn'}).format(new Date(Date.UTC(viewDate.getFullYear(),viewDate.getMonth(),15,12)));}catch(_){return fallbackCalendarNames().months[viewDate.getMonth()]+' '+viewDate.getFullYear();}})();
    const days=Array.from({length:42},(_,i)=>new Date(gridStart.getFullYear(),gridStart.getMonth(),gridStart.getDate()+i));
    const weekdayLabels=Array.from({length:7},(_,i)=>{
      const date=new Date(Date.UTC(2024,0,1+i,12));
      try{return new Intl.DateTimeFormat(getActiveLocale(),{weekday:'short',timeZone:'UTC',numberingSystem:'latn'}).format(date);}
      catch(_){return fallbackCalendarNames().weekdays[i];}
    });
    const calendarGrid=days.map(day=>{
      const key=localDateKey(day), inMonth=day.getMonth()===viewDate.getMonth(), isToday=key===todayDateKey, isSelected=key===selectedDate;
      const dayEvents=eventsForDate(day), dayAgendas=agendaRows().filter(a=>a.date===key).length, hp=hijriParts(day);
      return '<button type="button" data-calendar-day="'+key+'" class="min-h-[76px] rounded-xl border p-1.5 text-left '+(isSelected?'border-yufa-emerald bg-yufa-emerald-soft':isToday?'border-yufa-emerald/50 bg-yufa-surface':'border-yufa-border bg-yufa-surface')+' '+(!inMonth?'opacity-40':'')+'"><span class="flex items-center justify-between gap-1"><b class="text-sm '+(isToday?'text-yufa-emerald':'text-yufa-primary')+'">'+day.getDate()+'</b><small class="text-[9px] text-yufa-secondary">'+(hp?hp.day:'')+'</small></span><span class="block mt-1 text-[9px] text-yufa-secondary">'+pasaran(day)+'</span><span class="flex gap-1 mt-1">'+(dayEvents.length?'<i class="w-1.5 h-1.5 rounded-full bg-amber-400"></i>':'')+(dayAgendas?'<i class="w-1.5 h-1.5 rounded-full bg-yufa-emerald"></i>':'')+'</span></button>';
    }).join('');
    const agendaHtml=agendas.length?agendas.map(a=>'<article class="rounded-xl border border-yufa-border bg-yufa-surface p-3"><div class="flex items-start justify-between gap-2"><div class="min-w-0"><p class="text-xs font-bold text-yufa-primary">'+esc(a.title)+'</p><p class="mt-1 text-[10px] text-yufa-secondary">'+esc(a.time||'Sepanjang hari')+(a.note?' · '+esc(a.note):'')+'</p></div><div class="flex gap-1 shrink-0"><button type="button" data-agenda-edit="'+esc(a.id)+'" class="rounded-lg border border-yufa-border px-2 py-1 text-[10px]">Edit</button><button type="button" data-agenda-delete="'+esc(a.id)+'" class="rounded-lg bg-yufa-danger-soft text-yufa-danger px-2 py-1 text-[10px]">Hapus</button></div></div></article>').join(''):'<div class="py-8 text-center text-xs text-yufa-secondary">Belum ada agenda pada tanggal ini.</div>';
    const monthEvents=days.filter(day=>day.getMonth()===viewDate.getMonth()).flatMap(day=>eventsForDate(day)).sort((a,b)=>a.date.localeCompare(b.date));
    const eventHtml=monthEvents.length?monthEvents.map(e=>'<article class="rounded-xl border border-yufa-border bg-yufa-surface p-3"><div class="flex items-start justify-between gap-2"><p class="text-xs font-bold text-yufa-primary">'+esc(e.title)+'</p><span class="text-[10px] text-yufa-secondary shrink-0">'+esc(formatEventDate(e.date))+'</span></div><p class="mt-1 text-[10px] text-yufa-secondary">'+esc(e.category)+' · '+esc(e.source)+'</p></article>').join(''):'<div class="py-8 text-center text-xs text-yufa-secondary">Belum ada hari besar yang tercatat pada bulan ini.</div>';
    const form=editingId?agendaRows().find(a=>a.id===editingId):null;
    const now = new Date();
    const nowParts=window.YufaTimezone?.getZonedParts?.(now,activeZone);
    const defaultTime = String(nowParts?.hour ?? now.getHours()).padStart(2,'0')+':'+String(nowParts?.minute ?? now.getMinutes()).padStart(2,'0');
    const agendaForm=activeTab==='agenda'?'<form id="calendar-agenda-form" class="rounded-xl border border-yufa-border bg-yufa-elevated p-3 space-y-2"><p class="text-xs font-bold text-yufa-primary">'+(form?'Edit agenda':'Tambah agenda')+'</p><label class="block text-[10px] font-semibold text-yufa-secondary">Judul agenda<input name="title" required maxlength="80" class="yufa-field mt-1 px-3" value="'+esc(form?.title||'')+'" placeholder="Contoh: Rapat, belajar, janji temu"></label><div class="grid grid-cols-2 gap-2"><label class="block text-[10px] font-semibold text-yufa-secondary">Tanggal<input name="date" type="date" required class="yufa-field mt-1 px-3" value="'+esc(form?.date||selectedDate)+'"></label><label class="block text-[10px] font-semibold text-yufa-secondary">Waktu<input name="time" type="time" required class="yufa-field mt-1 px-3" value="'+esc(form?.time||defaultTime)+'"></label></div><label class="block text-[10px] font-semibold text-yufa-secondary">Keterangan (opsional)<input name="note" maxlength="180" class="yufa-field mt-1 px-3" value="'+esc(form?.note||'')+'" placeholder="Catatan agenda"></label><div class="flex gap-2"><button type="submit" class="flex-1 min-h-[42px] rounded-xl yufa-btn-primary text-xs font-bold">'+(form?'Simpan Perubahan':'Simpan Agenda')+'</button>'+(form?'<button type="button" id="calendar-agenda-cancel" class="min-h-[42px] rounded-xl border border-yufa-border px-3 text-xs">Batal</button>':'')+'</div></form>':'';
    root.innerHTML='<div class="space-y-3 animate-yufa-in pb-4"><section class="flex items-center justify-between gap-2"><div><p class="text-xs text-yufa-secondary">Kalender Masehi & Hijriah</p><h2 class="mt-1 text-2xl font-extrabold text-yufa-primary">Kalender</h2><p class="mt-1 text-[10px] text-yufa-secondary">Hari pasaran Jawa · agenda pribadi · hari besar</p></div></section><section class="yufa-dashboard-card p-3"><div class="flex items-center justify-between"><button id="calendar-prev" class="touch-target rounded-lg px-3 text-xl text-yufa-primary" aria-label="Bulan sebelumnya">‹</button><div class="text-center"><h3 class="text-sm font-extrabold text-yufa-primary">'+monthLabel+'</h3><p class="text-[10px] font-semibold text-yufa-emerald">'+esc(monthHijriSpan.label)+'</p></div><button id="calendar-next" class="touch-target rounded-lg px-3 text-xl text-yufa-primary" aria-label="Bulan berikutnya">›</button></div><div class="grid grid-cols-7 gap-1 mt-3">'+weekdayLabels.map(w=>'<div class="py-1 text-center text-[10px] font-semibold text-yufa-secondary">'+esc(w)+'</div>').join('')+calendarGrid+'</div><p class="mt-2 text-[9px] text-yufa-secondary">'+esc('Tanggal Hijriah merupakan estimasi otomatis berdasarkan kalender Umm al-Qura pada zona waktu aktif ('+activeZone+'). Penetapan awal bulan dapat berbeda menurut negara dan otoritas setempat.')+'</p></section><section class="space-y-3"><div class="grid grid-cols-2 rounded-xl bg-yufa-elevated p-1"><button type="button" data-calendar-tab="agenda" class="min-h-[40px] rounded-lg text-xs font-bold '+(activeTab==='agenda'?'bg-yufa-surface text-yufa-primary shadow':'text-yufa-secondary')+'">Agenda Saya</button><button type="button" data-calendar-tab="holidays" class="min-h-[40px] rounded-lg text-xs font-bold '+(activeTab==='holidays'?'bg-yufa-surface text-yufa-primary shadow':'text-yufa-secondary')+'">Hari Besar</button></div><div class="rounded-xl border border-yufa-border bg-yufa-surface p-3"><p class="text-[10px] text-yufa-secondary">'+esc(formatShort(d))+'</p><h3 class="mt-1 text-sm font-bold text-yufa-primary">'+(activeTab==='agenda'?'Agenda Saya':'Hari Besar')+'</h3><div class="mt-3 space-y-2">'+(activeTab==='agenda'?agendaHtml:eventHtml)+'</div></div>'+agendaForm+'</section></div>';
    if (persistentMenuBack) root.prepend(persistentMenuBack);
    root.querySelector('#calendar-prev')?.addEventListener('click',()=>{viewDate=new Date(viewDate.getFullYear(),viewDate.getMonth()-1,1);render(root);});
    root.querySelector('#calendar-next')?.addEventListener('click',()=>{viewDate=new Date(viewDate.getFullYear(),viewDate.getMonth()+1,1);render(root);});
    root.querySelectorAll('[data-calendar-day]').forEach(b=>b.addEventListener('click',()=>{selectedDate=b.dataset.calendarDay;editingId=null;render(root);}));
    root.querySelectorAll('[data-calendar-tab]').forEach(b=>b.addEventListener('click',()=>{activeTab=b.dataset.calendarTab;editingId=null;render(root);}));
    root.querySelector('#calendar-agenda-form')?.addEventListener('submit',e=>{
      e.preventDefault();
      const fd=new FormData(e.currentTarget);
      const title=String(fd.get('title')||'').trim(),date=String(fd.get('date')||''),time=String(fd.get('time')||''),note=String(fd.get('note')||'').trim();
      if(!title||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!/^\d{2}:\d{2}$/.test(time))return;
      const rows=agendaRows().slice();
      const previous=editingId?rows.find(a=>a.id===editingId):null;
      const timeZone=previous && previous.timeZone
        ? previous.timeZone
        : activeZone;
      if(editingId){
        const idx=rows.findIndex(a=>a.id===editingId);
        if(idx>=0)rows[idx]={...rows[idx],title,date,time,note,timeZone,updatedAt:new Date().toISOString()};
      }else rows.push({id:'agenda-'+Date.now()+'-'+Math.random().toString(36).slice(2,7),title,date,time,note,timeZone,createdAt:new Date().toISOString()});
      if(saveState({calendarAgendas:rows})){
        window.YUFA_NOTIFY_DEVICE?.('YUFA Finance',formatAgendaNotification(previous?'updated':'added',{title,date,time,note}),'yufa-agenda-'+(editingId||'new')+'-'+Date.now());
        selectedDate=date;viewDate=new Date(fromKey(date).getFullYear(),fromKey(date).getMonth(),1);editingId=null;render(root);
      }
    });
    root.querySelector('#calendar-agenda-cancel')?.addEventListener('click',()=>{editingId=null;render(root);});
    root.querySelectorAll('[data-agenda-edit]').forEach(b=>b.addEventListener('click',()=>{editingId=b.dataset.agendaEdit;render(root);}));
    root.querySelectorAll('[data-agenda-delete]').forEach(b=>b.addEventListener('click',()=>{
      const id=b.dataset.agendaDelete;
      if(!window.confirm('Hapus agenda ini?'))return;
      const removed=agendaRows().find(a=>a.id===id);
      const rows=agendaRows().filter(a=>a.id!==id);
      if(saveState({calendarAgendas:rows})){
        if(removed)window.YUFA_NOTIFY_DEVICE?.('YUFA Finance',formatAgendaNotification('deleted',removed),'yufa-agenda-delete-'+id);
        editingId=null;render(root);
      }
    }));

  }
  if (typeof window.addEventListener === 'function') {
    window.addEventListener('yufa:internationalization-changed', () => {
      if (lastRenderRoot && lastRenderRoot.isConnected) render(lastRenderRoot);
    });
  }
  window.YufaCalendar={render,localDateKey,pasaran,hijriParts,hijriMonthSpan,eventsForDate,getActiveTimeZone,getTodayDateKey,formatAgendaNotification};
})();