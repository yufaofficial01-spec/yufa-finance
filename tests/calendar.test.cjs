'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'calendar.js'), 'utf8');
const context = { window: {}, Intl, Date, Math };
vm.runInNewContext(source, context);
const calendar = context.window.YufaCalendar;

test('calendar exports working local date and Javanese pasaran helpers', () => {
  assert.equal(calendar.localDateKey(new Date(2026, 11, 1)), '2026-12-01');
  assert.equal(calendar.pasaran(new Date(2026, 11, 1)), 'Pahing');
  assert.equal(calendar.pasaran(new Date(2026, 11, 2)), 'Pon');
  assert.equal(calendar.pasaran(new Date(2026, 11, 3)), 'Wage');
});

test('calendar includes national and international annual observances', () => {
  assert.ok(calendar.eventsForDate(new Date(2026, 10, 12)).some(e => e.title === 'Hari Ayah Nasional'));
  assert.ok(calendar.eventsForDate(new Date(2026, 11, 22)).some(e => e.title === 'Hari Ibu'));
  assert.ok(calendar.eventsForDate(new Date(2026, 9, 22)).some(e => e.title === 'Hari Santri Nasional'));
  assert.ok(calendar.eventsForDate(new Date(2026, 7, 17)).some(e => e.title === 'Hari Kemerdekaan Republik Indonesia'));
});

test('calendar computes movable international observance dates for each year', () => {
  const may = calendar.eventsForDate(new Date(2026, 4, 10));
  assert.ok(may.some(e => e.title === 'Hari Ibu Internasional'));
  const june = calendar.eventsForDate(new Date(2026, 5, 21));
  assert.ok(june.some(e => e.title === 'Hari Ayah Internasional'));
});

test('calendar Hijri estimation follows the active IANA time zone without manual date adjustment', () => {
  assert.equal(typeof calendar.hijriParts, 'function');
  const result = calendar.hijriParts(new Date(2026, 11, 1));
  assert.ok(result && result.day > 0 && result.year);
  assert.match(source, /function getActiveTimeZone\(\)/);
  assert.match(source, /Umm al-Qura/);
  assert.doesNotMatch(source, /calendarHijriOffset|Atur Hijriah|window\.prompt/);
});

test('Hijri month names use numeric Umm al-Qura month mapping on Android ICU variants', () => {
  const december = calendar.hijriMonthSpan(2026, 11);
  assert.equal(december.label, 'Jumadil Akhirah – Rajab 1448 H');
  assert.deepEqual(Array.from(december.months, item => item.month), ['Jumadil Akhirah', 'Rajab']);
  assert.doesNotMatch(december.label, /Juni|Juli/);
  assert.match(source, /en-US-u-ca-islamic-umalqura/);
});

test('Gregorian month header lists every Hijri month crossed by that month', () => {
  const march = calendar.hijriMonthSpan(2027, 2);
  assert.equal(march.label, 'Ramadan – Syawal 1448 H');
  assert.deepEqual(Array.from(march.months, item => item.month), ['Ramadan', 'Syawal']);
  const april = calendar.hijriMonthSpan(2027, 3);
  assert.ok(april.label.includes('Syawal'));
});

test('new agenda defaults to the live device time while edits retain the saved time', () => {
  assert.match(source, /const nowParts=window\.YufaTimezone/);
  assert.match(source, /form\?\.time\|\|defaultTime/);
  assert.match(source, /time=String\(fd\.get\('time'\)\|\|''\)/);
  assert.match(source, /!\/\^\\d\{2\}:\\d\{2\}\$\//);
  assert.match(source, /rows\.push\(\{id:'agenda-'[\s\S]*?title,date,time,note,timeZone/);
  assert.match(source, /if\(saveState\(\{calendarAgendas:rows\}\)\)\{/);
});

test('calendar keeps the Menu back control when re-rendering after month navigation', () => {
  assert.match(source, /const persistentMenuBack = root\.querySelector\('\[data-yufa-menu-back\]'\)/);
  assert.match(source, /if \(persistentMenuBack\) root\.prepend\(persistentMenuBack\)/);
});

test('calendar local reminder notifications use the active app language without translating user agenda text', () => {
  const english = { agendaAdded:'Agenda added', agendaUpdated:'Agenda updated', agendaDeleted:'Agenda deleted', atTime:'at', defaultAgenda:'Agenda' };
  context.window.YufaInternationalization = { t:(key)=>english[key] || key };
  assert.equal(calendar.formatAgendaNotification('added',{title:'Study Arabic',time:'09:30',note:'Bring notebook'}),'Agenda added: Study Arabic at 09:30 · Bring notebook');
  assert.equal(calendar.formatAgendaNotification('updated',{title:'Study Arabic',time:'09:30'}),'Agenda updated: Study Arabic at 09:30');
  assert.equal(calendar.formatAgendaNotification('deleted',{title:'Study Arabic',date:'2026-12-12',time:'09:30'}),'Agenda deleted: Study Arabic · 12 Des 2026 at 09:30');

  const arabic = { agendaAdded:'تمت إضافة الموعد', agendaUpdated:'تم تحديث الموعد', agendaDeleted:'تم حذف الموعد', atTime:'في الساعة', defaultAgenda:'موعد' };
  context.window.YufaInternationalization = { t:(key)=>arabic[key] || key };
  assert.equal(calendar.formatAgendaNotification('added',{title:'Study Arabic',time:'09:30',note:'Bring notebook'}),'تمت إضافة الموعد: Study Arabic في الساعة 09:30 · Bring notebook');
  assert.equal(calendar.formatAgendaNotification('deleted',{time:'09:30'}),'تم حذف الموعد: موعد في الساعة 09:30');
});
