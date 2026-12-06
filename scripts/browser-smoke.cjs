'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const mime = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.woff2': 'font/woff2'
};

async function main() {
  const server = http.createServer((req, res) => {
    let pathname;
    try { pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname); }
    catch (_) { res.writeHead(400).end('Bad request'); return; }
    const relative = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const file = path.resolve(root, relative);
    if (!file.startsWith(root + path.sep) && file !== path.join(root, 'index.html')) {
      res.writeHead(403).end('Forbidden'); return;
    }
    fs.readFile(file, (error, data) => {
      if (error) { res.writeHead(404).end('Not found'); return; }
      res.writeHead(200, { 'content-type': mime[path.extname(file)] || 'application/octet-stream' });
      res.end(data);
    });
  });

  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    const runtimeErrors = [];
    page.on('pageerror', error => runtimeErrors.push(error.stack || error.message));
    await page.goto('http://127.0.0.1:' + address.port + '/', { waitUntil: 'load', timeout: 60000 });
    await page.waitForSelector('#app-bottom-nav [data-nav-page="dashboard"]', { timeout: 20000 });

    const pages = [
      ['dashboard', 'Ringkasan Keuangan'],
      ['transactions', 'Transaksi'],
      ['menu', 'Semua Menu'],
      ['calendar', 'Kalender'],
      ['settings', 'Akun & keamanan']
    ];
    for (const [route, expected] of pages) {
      const result = await page.evaluate(({ route, expected }) => {
        if (route === 'calendar') {
          document.querySelector('#app-bottom-nav [data-nav-page="menu"]')?.click();
          document.querySelector('#app-main [data-yufa-menu="calendar"]')?.click();
        } else {
          document.querySelector('#app-bottom-nav [data-nav-page="' + route + '"]')?.click();
        }
        const main = document.getElementById('app-main');
        const text = main?.innerText || '';
        return { text, found: text.includes(expected), length: text.length };
      }, { route, expected });
      if (!result.found || result.length < 20) {
        throw new Error('Browser smoke failed on ' + route + ': expected "' + expected + '", rendered ' + result.length + ' characters.');
      }
      console.log('PASS browser route:', route);
    }

    const ui = await page.evaluate(() => {
      document.querySelector('#app-bottom-nav [data-nav-page="menu"]')?.click();
      const menuText = document.getElementById('app-main')?.innerText || '';
      const menuHasAdmin = menuText.includes('YUFA Admin Center');
      document.querySelector('#app-bottom-nav [data-nav-page="dashboard"]')?.click();
      const balance = document.getElementById('dashboard-balance-toggle');
      const theme = document.getElementById('shell-theme-toggle');
      const dimensions = element => {
        if (!element) return null;
        const style = getComputedStyle(element);
        return { width: style.width, height: style.height, radius: style.borderRadius };
      };
      return {
        menuHasAdmin,
        balance: dimensions(balance),
        theme: dimensions(theme),
        dateRule: (() => {
          const input = document.createElement('input');
          input.type = 'date';
          document.getElementById('app-main')?.appendChild(input);
          const style = getComputedStyle(input);
          const result = { display: style.display, height: style.height, alignItems: style.alignItems };
          input.remove();
          return result;
        })()
      };
    });
    if (ui.menuHasAdmin) throw new Error('Admin Center duplicate is present in Menu.');
    for (const key of ['balance', 'theme']) {
      if (!ui[key] || ui[key].width !== '44px' || ui[key].height !== '44px') {
        throw new Error(key + ' icon hit area is not 44x44: ' + JSON.stringify(ui[key]));
      }
    }
    if (ui.dateRule.height !== '44px' || ui.dateRule.alignItems !== 'center') {
      throw new Error('Native date input alignment rule mismatch: ' + JSON.stringify(ui.dateRule));
    }
    if (runtimeErrors.length) throw new Error('Uncaught browser runtime errors:\n' + runtimeErrors.join('\n\n'));
    console.log('PASS browser layout: Menu, 44x44 controls, native date alignment');
    console.log('PASS browser runtime: no uncaught page errors across five routes');
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
