// v132 (Dec 8). Jase: "what happened to humilitas? the virtue disappeared", right after he signed in on the new address.
// A copy that has never synced starts from the app's defaults stamped "now"; it must never win over his account.
// Run: node scripts/checks/fresh-device-check.js http://127.0.0.1:8792/index.html
const { chromium } = require('playwright');
const APP = process.argv[2] || 'http://127.0.0.1:8792/index.html';
const pg = iso => new Date(iso).toISOString().replace('Z', '+00:00');
let cloud = null;
let pass = 0, fail = 0;
const check = (name, ok, extra) => { if (ok) { pass++; console.log('PASS ' + name); } else { fail++; console.log('FAIL ' + name + (extra ? ' :: ' + extra : '')); } };

async function device(browser, name, errors, { signedIn = true } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  if (signedIn) await ctx.addInitScript(() => localStorage.setItem('agendaai_session',
    JSON.stringify({ access_token: 't', refresh_token: 'r', user_id: 'u1', email: 'j@x.com' })));
  await ctx.route('**/*supabase.co/**', async route => {
    const req = route.request(), url = new URL(req.url()), m = req.method();
    const json = (status, body) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname.endsWith('/rest/v1/app_state')) {
      const sel = url.searchParams.get('select') || '';
      if (m === 'GET') {
        if (!cloud) return json(200, []);
        return json(200, [sel.includes('data') ? { data: cloud.data, updated_at: cloud.updated_at } : { updated_at: cloud.updated_at }]);
      }
      const body = JSON.parse(req.postData() || '{}');
      if (m === 'POST') { cloud = { data: body.data, updated_at: pg(body.updated_at) }; return route.fulfill({ status: 201, body: '' }); }
      if (m === 'PATCH') {
        const want = (url.searchParams.get('updated_at') || '').replace(/^eq\./, '');
        if (!cloud || new Date(want).getTime() !== new Date(cloud.updated_at).getTime()) return json(200, []);
        cloud = { data: body.data, updated_at: pg(body.updated_at) };
        return json(200, [{ updated_at: cloud.updated_at }]);
      }
    }
    if (m === 'GET') return json(200, []);
    return json(201, []);
  });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(`${name}: ${e.message}`));
  await page.goto(APP);
  if (signedIn) await page.waitForFunction(() => typeof state === 'object' && localStorage.getItem('agendaai_synced_at'), null, { timeout: 15000 });
  else await page.waitForFunction(() => typeof state === 'object');
  await page.evaluate(() => { document.querySelectorAll('.modal.open').forEach(m => m.classList.remove('open')); });
  return { page, ctx };
}

// His account as it was before: a renamed default virtue, a renamed default tally, a renamed focus type, a day
// template, a virtue of his own, a to-do, and a deleted default virtue. Saved two hours ago.
function hisAccount() {
  const d = cloud.data;
  const v = d.franklin.virtues.find(x => x.id === 'virtue-comitas');
  v.name = 'Humilitas'; v.definition = 'Knowing my place and staying teachable.';
  d.franklin.virtues.push({ id: 'virtue-own', name: 'Fortitudo', definition: 'Courage.', createdAt: '2026-11-01T12:00:00.000Z' });
  d.franklin.virtues = d.franklin.virtues.filter(x => x.id !== 'virtue-xenia');
  d.meta.tombstones = Object.assign({}, d.meta.tombstones, { 'franklin.virtues:virtue-xenia': '2026-11-02T12:00:00.000Z' });
  d.franklin.virtues = d.franklin.virtues.filter(x => x.id !== 'virtue-ophrosyne');   // removed long ago, before deletes were remembered
  d.franklin.tallies.find(t => t.id === 'tally-impulse').label = 'Doomscrolling';
  d.focusTypes = [{ id: 'work', label: 'Deep work', color: 'blue', order: 0, archived: false, createdAt: '2026-11-01' },
    { id: 'reading', label: 'Reading', color: 'purple', order: 1, archived: false, createdAt: '2026-11-01' }];
  d.templates = [{ id: 'tpl-school', name: 'School day', items: [] }];
  d.items.push({ id: 'todo-1', title: 'Calc test 3 review', date: new Date().toISOString().slice(0, 10), trackCompletion: true, priority: 'normal', notes: '', createdAt: '2026-12-01T12:00:00.000Z' });
  const old = new Date(Date.now() - 2 * 3600e3).toISOString();
  d.meta.updated_at = old;
  cloud.updated_at = pg(old);
}

const pick = page => page.evaluate(() => ({
  humilitas: (state.franklin.virtues.find(x => x.id === 'virtue-comitas') || {}).name,
  definition: (state.franklin.virtues.find(x => x.id === 'virtue-comitas') || {}).definition,
  own: state.franklin.virtues.some(x => x.id === 'virtue-own'),
  xenia: state.franklin.virtues.some(x => x.id === 'virtue-xenia'),
  ophrosyne: state.franklin.virtues.some(x => x.id === 'virtue-ophrosyne'),
  tally: (state.franklin.tallies.find(t => t.id === 'tally-impulse') || {}).label,
  focus: ((state.focusTypes || []).find(t => t.id === 'work') || {}).label,
  templates: (state.templates || []).length,
  todos: state.items.map(i => i.id),
}));

(async () => {
  const browser = await chromium.launch();
  const errors = [];

  // His phone, long ago: writes the account
  const first = await device(browser, 'phone', errors);
  check('(the first device writes the account)', !!cloud);
  check('the app is v132 or later', await first.page.evaluate(() => Number(APP_VERSION.slice(1)) >= 132));
  await first.ctx.close();
  hisAccount();

  // A new address (or a new phone): never synced, nothing of his on it, its defaults stamped now
  const fresh = await device(browser, 'new address', errors);
  let s = await pick(fresh.page);
  check('a copy that never synced keeps his renamed default virtue (Humilitas) and its wording',
    s.humilitas === 'Humilitas' && s.definition === 'Knowing my place and staying teachable.', JSON.stringify(s));
  check('...and his own virtues, and a default he deleted stays deleted', s.own && !s.xenia, JSON.stringify(s));
  check('...and a default missing from his account is never brought back by the new copy', !s.ophrosyne, JSON.stringify(s));
  check('...and his renamed tally and focus type', s.tally === 'Doomscrolling' && s.focus === 'Deep work', JSON.stringify(s));
  check('...and his day templates (they are not records, so they used to come from the newer copy)', s.templates === 1, JSON.stringify(s));
  check('...and his to-dos', s.todos.includes('todo-1'), JSON.stringify(s.todos));
  const c = cloud.data;
  check('the account is never overwritten with the defaults',
    c.franklin.virtues.find(x => x.id === 'virtue-comitas').name === 'Humilitas' && c.templates.length === 1
    && c.franklin.tallies.find(t => t.id === 'tally-impulse').label === 'Doomscrolling', JSON.stringify(c.franklin.virtues.map(v => v.name)));
  check('once synced, the copy remembers the account (it is not "never synced" next time)',
    await fresh.page.evaluate(() => !neverSynced()));

  // After that, it syncs like any device: an edit there goes up, and a newer edit elsewhere comes down
  await fresh.page.evaluate(async () => {
    state.franklin.virtues.find(x => x.id === 'virtue-own').name = 'Fortitudo (courage)';
    saveState(); if (_syncTimer) clearTimeout(_syncTimer); await _doPush();
  });
  check('after its first sync it saves to the account like any device',
    cloud.data.franklin.virtues.find(x => x.id === 'virtue-own').name === 'Fortitudo (courage)');
  await fresh.ctx.close();

  // A copy with things he made before signing in: those are added; everything the account has stays the account's
  const before = await device(browser, 'signed out', errors, { signedIn: false });
  await before.page.evaluate(() => {
    state.items.push({ id: 'made-offline', title: 'Buy printer ink', date: new Date().toISOString().slice(0, 10), trackCompletion: true, priority: 'normal', notes: '', createdAt: new Date().toISOString() });
    saveState();
  });
  await before.page.evaluate(async () => {
    setSession({ access_token: 't', refresh_token: 'r', user_id: 'u1', email: 'j@x.com' });
    await guardedInitialSync();
  });
  s = await pick(before.page);
  check('signing in on a copy with things made before: they are added', s.todos.includes('made-offline'), JSON.stringify(s.todos));
  check('...and his account still wins for everything it has (Humilitas, templates, tally)',
    s.humilitas === 'Humilitas' && s.templates === 1 && s.tally === 'Doomscrolling' && s.todos.includes('todo-1'), JSON.stringify(s));
  check('...and both end up in the account', cloud.data.items.some(i => i.id === 'made-offline') && cloud.data.franklin.virtues.find(x => x.id === 'virtue-comitas').name === 'Humilitas');
  await before.ctx.close();

  check('no page errors', errors.length === 0, errors.join(' | '));
  console.log(`\n${pass} passed, ${fail} failed`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
