'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'..','internationalization.js'),'utf8');

function loadForLanguage(language) {
  const window={navigator:{language},Intl,Date,Map,WeakMap,Set,Object,String,Array,Math,RegExp};
  const context={window};
  vm.runInNewContext(source,context);
  return window.YufaInternationalization;
}

test('central static UI translations cover navigation and common finance controls in English',()=>{
  const i18n=loadForLanguage('en-US');
  assert.equal(i18n.getLanguage(),'en');
  assert.equal(i18n.translateUiText('Beranda'),'Home');
  assert.equal(i18n.translateUiText('Transaksi'),'Transactions');
  assert.equal(i18n.translateUiText('Dompet'),'Wallets');
  assert.equal(i18n.translateUiText('Tambah Transaksi'),'Add Transaction');
  assert.equal(i18n.translateUiText('Kata sandi'),'Password');
});

test('central static UI translations cover navigation and common finance controls in Arabic',()=>{
  const i18n=loadForLanguage('ar');
  assert.equal(i18n.getLanguage(),'ar');
  assert.equal(i18n.translateUiText('Beranda'),'الرئيسية');
  assert.equal(i18n.translateUiText('Transaksi'),'المعاملات');
  assert.equal(i18n.translateUiText('Dompet'),'المحافظ');
  assert.equal(i18n.translateUiText('Tambah Transaksi'),'إضافة معاملة');
  assert.equal(i18n.translateUiText('Kata sandi'),'كلمة المرور');
});

test('unmapped user-generated text is preserved and unsupported languages fall back to Indonesian',()=>{
  const i18n=loadForLanguage('fr-FR');
  assert.equal(i18n.getLanguage(),'id');
  const userText='Catatan khusus milik pengguna 17';
  assert.equal(i18n.translateUiText(userText),userText);
  assert.equal(i18n.translateUiText('Beranda'),'Beranda');
});

test('static localization uses mutation observers and applies translations to dynamic UI',()=>{
  assert.ok(source.includes('new MutationObserver(function ()'));
  assert.ok(source.includes('applyStaticDomTranslations(root.document.body)'));
  assert.ok(source.includes('attributeFilter:[\'placeholder\',\'title\',\'aria-label\']'));
  assert.ok(source.includes('htmlElement.dir = direction') || source.includes('documentElement.dir = direction') || source.includes("setAttribute('dir', direction)"));
});
