'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const auth = fs.readFileSync(path.join(root, 'cloud/auth-panel.js'), 'utf8');
const integration = fs.readFileSync(path.join(root, 'cloud/cloud-auth-integration.js'), 'utf8');
const nav = html.match(/<nav\s+id="app-bottom-nav"[\s\S]*?<\/nav>/)?.[0] || '';
assert.equal((nav.match(/data-nav-page=/g) || []).length, 5, 'bottom navigation has exactly five destinations');
for (const label of ['Beranda', 'Transaksi', 'Menu', 'Analisis', 'Pengaturan']) assert.ok(nav.includes(label), `bottom navigation includes ${label}`);
assert.ok(nav.includes('data-nav-page="menu"'), 'center destination opens the feature menu');
assert.ok(!nav.includes('data-nav-page="dreams"'), 'dreams is no longer a direct bottom tab');
assert.ok(html.includes('id="yufa-login-layer"') && html.includes('id="yufa-login-panel"'), 'login gate appears before the app shell');
assert.ok(!html.includes('yufa-offline-continue'), 'login gate does not expose a fourth offline option');
assert.ok(auth.includes('Buat akun pribadi YUFA Finance') && auth.includes('Lupa kata sandi?'), 'first login screen offers self-registration and password recovery');
assert.ok(!auth.includes('signInWithGoogle') && !auth.includes('OAuth'), 'login screen contains no third-party identity provider');
assert.ok(auth.includes("if (mode === 'login')"), 'email/password login is the initial unauthenticated screen');
const menu = html.match(/function renderMenuPage\(\)[\s\S]*?function renderReportsPage/)?.[0] || '';
const menuTargets = [...menu.matchAll(/data-yufa-menu="([^"]+)"/g)].map(match => match[1]);
assert.deepEqual(menuTargets, ['wallets', 'dreams', 'budget', 'bills', 'reports', 'categories', 'investments', 'debts', 'calendar'], 'menu contains the requested features');
for (const route of ["navigateToPage('wallets')", "navigateToPage('dreams')", "navigateToPage('budget')", "navigateToPage('bills')", "navigateToPage('reports')", "navigateToPage('categories')"]) assert.ok(menu.includes(route), `menu routes correctly with ${route}`);
assert.ok(menu.includes("navigateToPage('budget')"), 'Anggaran menu opens its own route');
assert.ok(html.includes('function renderBudgetPage()'), 'Anggaran has a dedicated renderer');
assert.ok(!html.includes('data-stage9-tab="budgets"'), 'Anggaran tab is absent from Impian');
assert.ok(html.includes('data-yufa-menu-back'), 'menu feature pages have a back-to-menu control');
assert.ok(html.includes("main.querySelector('[data-yufa-menu-back]')?.addEventListener('click', () => navigateToPage('menu'))"), 'Tagihan binds its back button directly so it survives local rerenders');
assert.ok(
  html.includes('function _stage13PeriodMetrics') &&
  html.includes('const rows=effectiveEnd<start?[]:_engineTransactions(state).filter(tx=>') &&
  html.includes('txDate>=start&&txDate<=effectiveEnd'),
  'reports use the canonical financial-engine transaction collection and cap current periods at today'
);
assert.ok(html.includes('function _stage13GenerateMissingReports') && html.includes('const fresh=_stage13GenerateReport(state,period'), 'existing reports refresh from current transactions');
assert.ok(html.includes('Rincian Seluruh Aktivitas Keuangan'), 'PDF contains transaction-level details');
assert.ok(html.includes("'walletName','toWalletName'"), 'CSV exports source and destination wallet names');
assert.ok(html.includes("id:'weekly:'+_stage13DateOnly(weekStart)"), 'weekly report covers the current week to date');
assert.ok(html.includes("id:'monthly:'+_stage13DateOnly(monthStart).slice(0,7)"), 'monthly report covers the current month to date');
assert.ok(html.includes("id:'yearly:'+String(today.getFullYear())"), 'yearly report covers the current year to date');
assert.ok(!html.includes('Akses cepat seluruh fitur keuangan'), 'Beranda does not contain the feature shortcut grid');
assert.ok(html.includes('id="yufa-settings-signout"'), 'logout is located in settings');
assert.ok(html.includes('id="yufa-settings-cloud-tools"'), 'account sync tools remain reachable in settings');
assert.ok(html.includes('id="yufa-settings-account-details"'), 'personal account details remain in settings');
assert.ok(!html.includes("if (target === 'family')"), 'family route is removed');
assert.ok(auth.includes('mountAccountTools(target)'), 'account tools can be moved into settings');
assert.ok(integration.includes('function signOut()') && integration.includes('function mountAccountTools(target)'), 'integration exposes settings account actions');
assert.ok(html.includes('<details>'), 'settings are presented as expandable sections');
const fadeIn = html.match(/@keyframes yufaFadeIn\s*\{[\s\S]*?\n    \}/)?.[0] || '';
const fadeClass = html.match(/\.animate-yufa-in\s*\{[^}]*\}/)?.[0] || '';
assert.ok(fadeIn && !/opacity\s*:/.test(fadeIn), 'page entrance animation never animates opacity, preventing translucent content during repeated renders');
assert.ok(/opacity\s*:\s*1\s*!important/.test(fadeClass), 'animated page content is forced fully opaque on iOS Safari');
assert.ok(auth.includes('signOut: () => cloud.signOut()'), 'settings can sign out through the auth adapter');
assert.ok(!auth.includes('type: \'checkbox\''), 'account sync no longer requires a visible checkbox');
assert.ok(html.includes('function renderMenuPage()'), 'menu has a dedicated page renderer');
assert.ok(html.includes("if (page === 'menu') return renderMenuPage();"), 'menu page is routed');
assert.ok(html.includes("if (page === 'wallets') renderWalletsPage();"), 'wallet page is routed');
assert.ok(html.includes("else if (page === 'investments') renderInvestmentsPage();"), 'investment page is routed');
assert.ok(html.includes("else if (page === 'budget') renderBudgetPage();"), 'budget page is routed');
assert.ok(html.includes("else if (page === 'bills') renderBillsPage();"), 'bill page is routed');
assert.ok(html.includes("else if (page === 'reports') renderReportsPage();"), 'report page is routed');
assert.ok(html.includes("else if (page === 'categories') renderCategoriesPage();"), 'category page is routed');
const eventSetup = html.match(/function setupEventListeners\(\)[\s\S]*?\n    }\n\n\n    \/\* =/)?.[0] || '';
assert.ok(eventSetup.includes("document.addEventListener('click'") && eventSetup.includes("closest?.('#app-bottom-nav [data-nav-page]')"), 'primary navigation uses delegated click handling that survives inner page rerenders');
assert.ok(eventSetup.indexOf('_yufaNavigationDelegationBound = true') < eventSetup.indexOf('initializeSafely(\'modal\''), 'primary navigation is attached before optional initializers');
assert.ok(!eventSetup.includes("querySelectorAll('[data-nav-page]')"), 'navigation avoids brittle per-button bindings');
assert.ok(!menu.includes('yufa-admin-menu-section') && !menu.includes('mountAdminTools'), 'Menu contains feature tiles only and does not mount Admin Center');
assert.ok(html.includes("mountAdminTools?.(document.getElementById('yufa-admin-section'))"), 'owner Admin Center remains mounted from Settings');
assert.ok(html.includes('function recoverStaleModalLayer()'), 'stale full-screen modal click shields can be cleared');
console.log('redesign-navigation: five-tab navigation and personal-account assertions passed');

for (const key of ['health', 'bills', 'wallets', 'recent-transactions']) {
  assert.ok(html.includes('data-dashboard-collapse-card="' + key + '"'), key + ' dashboard card is collapsible');
  assert.ok(html.includes('data-dashboard-body="' + key + '"'), key + ' content has its own collapse panel');
  assert.ok(html.includes('data-dashboard-collapse="' + key + '"'), key + ' has header and chevron controls');
}
assert.equal((html.match(/data-dashboard-collapse-card=/g) || []).length, 4,
  'exactly the four requested Home cards are collapsible');
assert.match(html, /class="[^"]*yufa-dashboard-collapse-panel is-collapsed[^"]*" data-dashboard-body="health"/);
assert.match(html, /class="[^"]*yufa-dashboard-collapse-panel is-collapsed[^"]*" data-dashboard-body="bills"/);
assert.match(html, /class="[^"]*yufa-dashboard-collapse-panel is-collapsed[^"]*" data-dashboard-body="wallets"/);
assert.match(html, /class="[^"]*yufa-dashboard-collapse-panel is-collapsed[^"]*" data-dashboard-body="recent-transactions"/);
assert.match(html, /button.addEventListener('click', (event) => {s*event.preventDefault();s*event.stopPropagation();[sS]*?data-dashboard-body/);
assert.match(html, /button.addEventListener('click', (event) => {s*event.stopPropagation();s*const target = button.getAttribute('data-dashboard-nav')/,
  'Kelola and Lihat semua actions do not bubble into card collapse handlers');
assert.match(html, /function scrollAllAppContainersToTop()/);
assert.match(html, /window.scrollTo({ top: 0, left: 0, behavior: 'smooth' })/);
assert.match(html, /document.documentElement.scrollTop = 0/);
assert.match(html, /document.body.scrollTop = 0/);
assert.match(html, /appRoot.querySelectorAll('*').forEach/);
assert.match(html, /Re-rendering the active destination is a soft refresh/);
assert.match(html, /renderStage8Page(target, getState());s*scrollAllAppContainersToTop()/);
assert.match(html, /updateState({ ui: { activePage: target } }, { reason: 'navigation' });s*scrollAllAppContainersToTop()/);


assert.ok(html.includes("layer.style.display = 'flex'") && html.includes("layer.style.display = 'none'"), 'modal layer has explicit open/closed display states');
assert.ok(html.includes("layer.style.pointerEvents = 'none'") && html.includes("layer.setAttribute('hidden', '')"), 'closed modal cannot intercept Settings taps');
assert.ok(html.includes("attributeFilter: ['class', 'style', 'hidden', 'aria-hidden']"), 'modal observer detects every visibility state mutation');
assert.ok(html.includes("layer.hidden = false") && html.includes("layer.hidden = true"), 'modal hidden attribute follows modal state');
console.log('interaction-recovery: modal shield and navigation guard assertions passed');
