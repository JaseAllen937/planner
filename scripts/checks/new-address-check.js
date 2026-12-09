// v131 (Dec 8). Jase: "I changed the domain to kjsvault.it.com, send the command to start claude code and change the code
// to allow it to link to that however that may be possible".
// Serves this folder as if it were kjsvault.org, kjsvault.it.com and localhost, so no network is used.
// Run: node scripts/checks/new-address-check.js
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..');
let pass = 0, fail = 0;
const check = (name, ok, extra) => { if (ok) { pass++; console.log('PASS ' + name); } else { fail++; console.log('FAIL ' + name + (extra ? ' :: ' + extra : '')); } };
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };

async function open(browser, url, session) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  await ctx.route(/^https?:\/\/(kjsvault\.org|www\.kjsvault\.org|kjsvault\.it\.com)\//, route => {
    const u = new URL(route.request().url());
    const file = path.join(ROOT, decodeURIComponent(u.pathname === '/' ? '/index.html' : u.pathname));
    if (!file.startsWith(ROOT) || !fs.existsSync(file)) return route.fulfill({ status: 404, body: 'not found' });
    route.fulfill({ status: 200, contentType: TYPES[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
  });
  await ctx.route(/supabase\.co/, route => route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  if (session) await ctx.addInitScript(() => localStorage.setItem('agendaai_session', JSON.stringify({ user_id: 'u1', access_token: 't', refresh_token: 'r', expires_at: 9999999999 })));
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(url);
  await page.waitForFunction(() => typeof state === 'object' && typeof renderMovedBar === 'function');
  await page.waitForTimeout(300);
  await page.evaluate(() => { morningDismissedFor = todayDate(); document.querySelectorAll('.modal.open').forEach(m => m.classList.remove('open')); });
  return { ctx, page, errors };
}
const bar = page => page.evaluate(() => { const b = document.getElementById('moved-bar'); return b && { text: b.textContent.replace(/\s+/g, ' ').trim(), disabled: (b.querySelector('#moved-go') || {}).disabled }; });

(async () => {
  const browser = await chromium.launch();
  const sessionKey = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').match(/const SESSION_KEY\s*=\s*'([^']+)'/);
  check('(the check knows the app\'s session key)', !!sessionKey, 'SESSION_KEY not found');

  // The new address: works as it is, nothing to say
  let { ctx, page, errors } = await open(browser, 'https://kjsvault.it.com/index.html');
  check('the app is v131 or later', await page.evaluate(() => Number(APP_VERSION.slice(1)) >= 131));
  check('on kjsvault.it.com the app opens with no notice', (await bar(page)) === null);
  check('the manifest and service worker are relative, so they work on any address',
    await page.evaluate(async () => { const m = await (await fetch('./manifest.json')).json(); return m.start_url.startsWith('./') && m.scope === './'; }));
  check('no page errors on the new address', errors.length === 0, errors.join(' | '));
  await ctx.close();

  // The old address, signed out: says where it lives, and to sign in first so nothing is left behind
  ({ ctx, page, errors } = await open(browser, 'https://kjsvault.org/index.html'));
  let b = await bar(page);
  check('the old address says AgendaAI lives at kjsvault.it.com now', b && /lives at kjsvault\.it\.com now/.test(b.text), JSON.stringify(b));
  check('signed out, it asks him to sign in here first, and the button waits', b && /Sign in here first/.test(b.text) && b.disabled === true, JSON.stringify(b));
  await ctx.close();

  // The old address, signed in: syncs, then opens the new address
  ({ ctx, page, errors } = await open(browser, 'https://kjsvault.org/index.html'));   // signs in after it opens
  await page.evaluate(k => { localStorage.setItem(k, JSON.stringify({ user_id: 'u1', access_token: 't', refresh_token: 'r', expires_at: 9999999999 }));
    morningDismissedFor = todayDate(); render(); document.querySelectorAll('.modal.open').forEach(m => m.classList.remove('open')); }, sessionKey && sessionKey[1]);
  b = await bar(page);
  check('signed in, it says everything comes with him, and the button works', b && /everything comes with you/.test(b.text) && b.disabled === false, JSON.stringify(b));
  await page.evaluate(() => { window.__synced = 0; syncNow = async () => { window.__synced++; _pushFailed = true; }; });
  await page.click('#moved-go');
  await page.waitForTimeout(200);
  b = await bar(page);
  check('when the sync fails it stays put and says so (nothing is left behind)',
    page.url().startsWith('https://kjsvault.org/') && /Couldn't sync/.test(b.text) && await page.evaluate(() => window.__synced === 1), page.url() + ' ' + JSON.stringify(b));
  await page.evaluate(() => { syncNow = async () => { window.__synced++; _pushFailed = false; }; });
  await Promise.all([page.waitForURL('https://kjsvault.it.com/index.html'), page.click('#moved-go')]);
  check('when the sync works it opens kjsvault.it.com', page.url() === 'https://kjsvault.it.com/index.html', page.url());
  check('no page errors on the old address', errors.length === 0, errors.join(' | '));
  await ctx.close();

  // The Hub page
  {
    const c2 = await browser.newContext({ serviceWorkers: 'block' });
    await c2.route(/^https?:\/\/(kjsvault\.org|kjsvault\.it\.com)\//, route => {
      const u = new URL(route.request().url());
      const file = path.join(ROOT, u.pathname);
      route.fulfill({ status: fs.existsSync(file) ? 200 : 404, contentType: TYPES[path.extname(file)] || 'text/plain', body: fs.existsSync(file) ? fs.readFileSync(file) : '' });
    });
    await c2.route(/supabase\.co/, route => route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
    page = await c2.newPage();
    errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto('https://kjsvault.org/hub.html');
    await page.waitForTimeout(400);
    const link = await page.evaluate(() => { const a = document.querySelector('#moved-bar #moved-go'); return a && a.href; });
    check('the old Hub address links to the Hub on kjsvault.it.com', link === 'https://kjsvault.it.com/hub.html', link);
    await page.goto('https://kjsvault.it.com/hub.html');
    await page.waitForTimeout(400);
    check('the Hub on the new address has no notice', await page.evaluate(() => !document.getElementById('moved-bar')));
    check('no page errors in the Hub', errors.length === 0, errors.join(' | '));
    await c2.close();
  }

  // The push contact moved too
  const sender = fs.readFileSync(path.join(ROOT, 'scripts', 'send-reminders.js'), 'utf8');
  check('the daily reminder names kjsvault.it.com as its contact, not the old address', /'https:\/\/kjsvault\.it\.com'/.test(sender) && !/kjsvault\.org/.test(sender));

  console.log(`\n${pass} passed, ${fail} failed`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
