'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),h=fs.readFileSync(path.join(root,'index.html'),'utf8'),mirror=fs.readFileSync(path.join(root,'YUFA_Finance.html'),'utf8'),sw=fs.readFileSync(path.join(root,'service-worker.js'),'utf8');
assert.equal(h,mirror,'HTML entrypoints must remain identical');
assert.match(h,/function _stage13ReadableBackupHtml\(payload\)/);assert.match(h,/function _stage13ReadReports\(\)/);assert.match(h,/function _stage13WriteReports\(reports\)/);
assert.match(h,/Daftar Dompet/);assert.match(h,/Riwayat Semua Transaksi/);assert.match(h,/Anggaran/);assert.match(h,/Tagihan/);assert.match(h,/Impian/);
assert.match(h,/id="yufa-finance-backup-payload"/);
assert.match(h,/function _stage13ParseImport\(raw\)[\s\S]*?yufa-finance-backup-payload/);
assert.match(h,/accept="\.html,\.json,text\/html,application\/json"/);
assert.match(h,/function _stage13PeriodDefs[\s\S]*?end:_stage13DateOnly\(weekEnd\)/);
assert.match(h,/end:_stage13DateOnly\(monthEnd\)/);assert.match(h,/end:_stage13DateOnly\(yearEnd\)/);
assert.match(h,/registration\.showNotification/);assert.match(h,/Notification\.requestPermission\(\)/);
assert.match(h,/openSections\.forEach/);assert.match(h,/const played=_yufaPlaySound\('success',true\)/);
assert.match(sw,/yufa-finance-shell-v45/);
console.log('settings-backup-notifications-reports: all assertions passed');
assert.match(h,/stage13-export-transfer-json/);assert.match(h,/YUFA_Finance_Transfer_[\s\S]*?application\/json/);assert.match(h,/onboardingComplete: state\?\.ui\?\.onboardingCompleted/);
assert.doesNotMatch(h,/stage13-install-app|stage13-install-status|Pasang aplikasi di perangkat/);

assert.match(h,/stage13-range-start/);assert.match(h,/stage13-range-end/);assert.match(h,/_stage13GenerateRangeReport/);assert.match(h,/id="wb7-admin-fee"/);assert.match(h,/Biaya Admin Transfer/);
