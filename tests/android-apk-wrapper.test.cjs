const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const config = JSON.parse(read('capacitor.config.json'));
const pkg = JSON.parse(read('package.json'));
const activity = read('android-wrapper/MainActivity.java');
const workflow = read('.github/workflows/build-android-apk.yml');
const html = read('index.html');

assert.equal(config.appId, 'com.yufa.finance');
assert.equal(config.appName, 'YUFA Finance');
assert.equal(config.webDir, 'www');
assert.equal(config.server, undefined, 'APK should bundle the existing app instead of depending on workers.dev at launch');
assert.equal(pkg.dependencies['@capacitor/android'], '7.4.3');
assert.equal(pkg.dependencies['@capacitor/core'], '7.4.3');
assert.match(activity, /extends BridgeActivity/);
assert.match(activity, /addJavascriptInterface\(new YufaNativeBridge\(\), "YufaNative"\)/);
assert.match(activity, /isTrustedAppOrigin/);
assert.match(activity, /"localhost"/);
assert.match(activity, /Intent\.ACTION_CREATE_DOCUMENT/);
assert.match(activity, /openOutputStream/);
assert.match(workflow, /cp index\.html YUFA_Finance\.html manifest\.webmanifest service-worker\.js www\//);
assert.match(workflow, /cp -R brand cloud icons storage www\//);
assert.match(workflow, /assembleDebug/);
assert.match(workflow, /actions\/upload-artifact@v4/);
assert.match(html, /window\.YufaNative\.saveTextFile/);
assert.match(html, /emailRedirectTo: 'https:\/\/yufa-finance\.yufaofficial01\.workers\.dev\//);
assert.match(html, /passwordResetRedirectTo: 'https:\/\/yufa-finance\.yufaofficial01\.workers\.dev\//);
assert.match(html, /id="stage13-import-file" type="file"/);

console.log('android-apk-wrapper: all assertions passed');
