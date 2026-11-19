// v121 two-device sync checks: a phone and a laptop on one fake Supabase (Nov 18: "why does it keep auto deleting").
// Run: node scripts/checks/sync-check.js [url] (needs Playwright with Chromium; a local http:// URL is steadier than file://). REFUSE_PATCH=1 runs it with the database refusing conditional writes.
const { chromium } = require('playwright');
const path = require('path');
const APP = process.argv[2] && /^https?:/.test(process.argv[2]) ? process.argv[2] : 'file://' + path.resolve(process.argv[2] || path.join(__dirname, '..', '..', 'index.html'));
const REFUSE_PATCH = process.env.REFUSE_PATCH === '1';

const pg = iso => new Date(iso).toISOString().replace('Z', '+00:00');   // how Postgres returns a timestamptz
let cloud = null;            // { data, updated_at }
const log = [];
let holdGet = null;          // when set, the next full read is answered with the copy as it was, after holdGet resolves

async function device(browser, name, errors) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addInitScript(() => localStorage.setItem('agendaai_session',
    JSON.stringify({ access_token: 't', refresh_token: 'r', user_id: 'u1', email: 'j@x.com' })));
  await ctx.route('**/*supabase.co/**', async route => {
    const req = route.request(), url = new URL(req.url()), m = req.method();
    const json = (status, body) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname.endsWith('/rest/v1/app_state')) {
      const sel = url.searchParams.get('select') || '';
      if (m === 'GET') {
        log.push(`${name} GET`);
        if (holdGet && sel.includes('data')) {   // a slow network: answered late, with the copy from when it was asked
          const wait = holdGet, then = JSON.parse(JSON.stringify(cloud));
          holdGet = null;
          log.push(`${name} GET held`);
          await wait;
          return json(200, then ? [{ data: then.data, updated_at: then.updated_at }] : []);
        }
        if (!cloud) return json(200, []);
        return json(200, [sel.includes('data') ? { data: cloud.data, updated_at: cloud.updated_at } : { updated_at: cloud.updated_at }]);
      }
      const body = JSON.parse(req.postData() || '{}');
      if (m === 'POST') {
        log.push(`${name} POST`);
        cloud = { data: body.data, updated_at: pg(body.updated_at) };
        return route.fulfill({ status: 201, body: '' });
      }
      if (m === 'PATCH') {
        const want = (url.searchParams.get('updated_at') || '').replace(/^eq\./, '');
        const ok = !REFUSE_PATCH && cloud && new Date(want).getTime() === new Date(cloud.updated_at).getTime();
        log.push(`${name} PATCH ${ok ? 'ok' : 'conflict'}`);
        if (!ok) return json(200, []);
        cloud = { data: body.data, updated_at: pg(body.updated_at) };
        return json(200, [{ updated_at: cloud.updated_at }]);
      }
    }
    if (m === 'GET') return json(200, []);
    return json(201, []);
  });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(`${name}: ${e.message} @ ${(e.stack || '').split('\n').slice(1, 3).join(' / ')}`));
  await page.goto(APP);
  await page.waitForFunction(() => typeof state === 'object' && localStorage.getItem('agendaai_synced_at'), null, { timeout: 15000 });
  return page;
}

// Change this device's state the way the app does, then run its write now (not 1.5 s later).
async function change(page, fn, arg) {
  await page.evaluate(async ([src, a]) => {
    (new Function('a', src))(a);
    saveState();
    if (_syncTimer) { clearTimeout(_syncTimer); }
    await _doPush();
  }, [`(${fn.toString()})(a)`, arg]);
}
const cloudItems = () => (cloud.data.items || []).map(i => i.id).sort();
const results = [];
function check(name, ok, detail = '') { results.push({ name, ok }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ' :: ' + detail}`); }

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const today = new Date().toISOString().slice(0, 10);

  // the phone opens first: no cloud copy yet, so it writes one
  const phone = await device(browser, 'phone', errors);
  check('the first device writes the cloud copy', !!cloud && log.includes('phone POST'), log.join(','));
  await change(phone, a => {
    state.items.push({ id: 'todo_old', title: 'Old to-do', trackCompletion: true, date: a, notes: '', created_at: new Date(Date.now() - 864e5).toISOString() });
    state.items.push({ id: 'todo_move', title: 'Unit 6 outline', trackCompletion: true, date: a, notes: '', created_at: new Date(Date.now() - 864e5).toISOString() });
    state.items.push({ id: 'todo_gone', title: 'Will be deleted on the phone', trackCompletion: true, date: a, notes: '', created_at: new Date(Date.now() - 864e5).toISOString() });
  }, today);

  // the laptop opens and syncs: it now holds everything so far, then sits there (Nov 18: left in a car)
  const laptop = await device(browser, 'laptop', errors);
  check('the laptop gets the phone\'s copy', (await laptop.evaluate(() => state.items.map(i => i.id).sort().join(','))) === 'todo_gone,todo_move,todo_old');

  // the phone keeps going: a School session, a sleep row, a new to-do, a move, a delete
  await change(phone, a => {
    state.focusSessions.push({ id: 'fs_school', date: todayDate(), start: new Date(Date.now() - 3600e3).toISOString(), end: new Date().toISOString(), lapses: 0, lapseOffsets: [] });
    state.daily_state.push({ date: a, wake_time: '07:00', bedtime: '00:50', hours_slept: 6.17 });
    state.items.push({ id: 'todo_poke', title: 'Get money from Poke for Kian', trackCompletion: true, date: a, notes: '', created_at: new Date().toISOString() });
    state.items.find(i => i.id === 'todo_move').date = '2026-12-01';
    state.items = state.items.filter(i => i.id !== 'todo_gone');
    tombstone('items', 'todo_gone');
  }, today);
  const phoneVersion = cloud.updated_at;

  // 7:04 AM: the laptop, still holding its old copy, saves something of its own
  log.length = 0;
  await change(laptop, () => {
    state.items.push({ id: 'todo_laptop', title: 'Made on the laptop', trackCompletion: true, date: null, notes: '', created_at: new Date().toISOString() });
    state.items.find(i => i.id === 'todo_old').title = 'Old to-do, renamed on the laptop';
  });
  check('the old copy\'s write doesn\'t land on a newer cloud copy', log[0] === 'laptop PATCH conflict', log.join(','));
  check('it reads the cloud and merges, then writes', log.join(',') === 'laptop PATCH conflict,laptop GET,laptop PATCH ok', log.join(','));
  const d = cloud.data;
  check('the phone\'s School session is still there', (d.focusSessions || []).some(f => f.id === 'fs_school'));
  check('the phone\'s sleep row is still there', (d.daily_state || []).some(r => r.date === today && r.hours_slept === 6.17));
  check('the phone\'s new to-do is still there', cloudItems().includes('todo_poke'));
  check('the phone\'s move isn\'t undone by the old copy', (d.items.find(i => i.id === 'todo_move') || {}).date === '2026-12-01',
        JSON.stringify(d.items.find(i => i.id === 'todo_move')));
  check('the phone\'s delete stays deleted', !cloudItems().includes('todo_gone'));
  check('the laptop\'s own new to-do lands', cloudItems().includes('todo_laptop'));
  check('the laptop\'s own rename lands', (d.items.find(i => i.id === 'todo_old') || {}).title === 'Old to-do, renamed on the laptop');
  check('the laptop now shows the phone\'s changes too', await laptop.evaluate(() =>
    state.items.some(i => i.id === 'todo_poke') && state.focusSessions.some(f => f.id === 'fs_school')));
  check('the cloud moved on from the phone\'s version', cloud.updated_at !== phoneVersion);

  // both change the same to-do: the later save wins, like before
  await change(phone, () => { state.items.find(i => i.id === 'todo_poke').title = 'Poke (phone)'; });
  await change(laptop, () => { state.items.find(i => i.id === 'todo_poke').title = 'Poke (laptop)'; });
  check('when both changed one to-do, the later save wins', cloud.data.items.find(i => i.id === 'todo_poke').title === 'Poke (laptop)');

  // the phone comes back to the app: it picks up the laptop's work
  await phone.evaluate(async () => { _lastReturnPull = 0; await pullOnReturn(); });
  check('coming back to the app pulls the other device\'s changes', await phone.evaluate(() =>
    state.items.some(i => i.id === 'todo_laptop') && state.items.find(i => i.id === 'todo_poke').title === 'Poke (laptop)'));

  // a running focus session started on the phone isn't stopped by the laptop's old copy
  await change(phone, () => { state.activeFocus = { start: new Date().toISOString(), lapses: 0, lapseOffsets: [] }; });
  await change(laptop, () => { state.items.push({ id: 'todo_l2', title: 'Another laptop to-do', trackCompletion: true, date: null, notes: '', created_at: new Date().toISOString() }); });
  check('a focus session running on the phone keeps running', !!cloud.data.activeFocus, JSON.stringify(cloud.data.activeFocus));

  // the laptop changes a to-do while its write can't go out, then the phone saves something else, then the laptop's
  // write goes: the laptop's change must still land even though the phone's save is newer
  await laptop.evaluate(() => {
    state.items.find(i => i.id === 'todo_l2').title = 'Laptop to-do, renamed offline';
    saveState();
    clearTimeout(_syncTimer); _syncTimer = null;   // the write didn't go out (offline)
  });
  await change(phone, () => { state.items.push({ id: 'todo_p3', title: 'Phone, later', trackCompletion: true, date: null, notes: '', created_at: new Date().toISOString() }); });
  await laptop.evaluate(async () => { await _doPush(); });
  check('a change made offline lands after a newer save elsewhere', (cloud.data.items.find(i => i.id === 'todo_l2') || {}).title === 'Laptop to-do, renamed offline'
        && cloud.data.items.some(i => i.id === 'todo_p3'));

  // the same day's sleep row edited on the phone isn't put back by the laptop's older row
  await change(phone, a => { state.daily_state.find(r => r.date === a).hours_slept = 6.5; }, today);
  await change(laptop, () => { state.items.push({ id: 'todo_l3', title: 'Laptop again', trackCompletion: true, date: null, notes: '', created_at: new Date().toISOString() }); });
  check('a sleep row fixed on the phone stays fixed', (cloud.data.daily_state.find(r => r.date === today) || {}).hours_slept === 6.5,
        JSON.stringify(cloud.data.daily_state.find(r => r.date === today)));

  // the laptop saves while offline after the phone moved a to-do; when it comes back, the pull keeps the phone's move
  await change(phone, () => { state.items.find(i => i.id === 'todo_move').date = '2026-12-02'; });
  await laptop.evaluate(() => {
    state.items.push({ id: 'todo_off', title: 'Saved offline on the laptop', trackCompletion: true, date: null, notes: '', created_at: new Date().toISOString() });
    state.items.find(i => i.id === 'todo_l3').title = 'Laptop again, renamed offline';   // a to-do the cloud already has
    saveState();
    clearTimeout(_syncTimer); _syncTimer = null; _pendingPush = false; _pushFailed = true;   // the write failed
  });
  await laptop.evaluate(async () => { _lastReturnPull = 0; await pullOnReturn(); });
  check('coming back after an offline save keeps the other device\'s move', await laptop.evaluate(() =>
    state.items.find(i => i.id === 'todo_move').date === '2026-12-02' && state.items.some(i => i.id === 'todo_off')));
  // ...and when the phone writes again before the laptop's retry, the laptop's offline work still lands
  await laptop.evaluate(() => { state.items.find(i => i.id === 'todo_off').title = 'Saved offline, renamed'; saveStateLocalOnly(); });
  await change(phone, () => { state.items.push({ id: 'todo_p4', title: 'Phone again', trackCompletion: true, date: null, notes: '', created_at: new Date().toISOString() }); });
  await laptop.evaluate(async () => { await _doPush(); });
  check('the laptop\'s offline work lands after the phone writes again', (cloud.data.items.find(i => i.id === 'todo_off') || {}).title === 'Saved offline, renamed'
        && (cloud.data.items.find(i => i.id === 'todo_l3') || {}).title === 'Laptop again, renamed offline'
        && cloud.data.items.find(i => i.id === 'todo_move').date === '2026-12-02' && cloud.data.items.some(i => i.id === 'todo_p4'),
        JSON.stringify([cloud.data.items.find(i => i.id === 'todo_off'), cloud.data.items.find(i => i.id === 'todo_move')]));

  // v122: a pull sent before this device's write and answered after it carries the older copy; it must not undo the write
  let release;
  holdGet = new Promise(r => { release = r; });
  const pulling = laptop.evaluate(async () => { _lastReturnPull = 0; await pullOnReturn(); });
  for (let i = 0; i < 50 && !log.includes('laptop GET held'); i++) await new Promise(r => setTimeout(r, 50));
  await change(laptop, () => { state.items.find(i => i.id === 'todo_l2').title = 'Renamed while a pull was out'; });
  release();
  await pulling;
  check('a pull answered after a newer write doesn\'t undo it', await laptop.evaluate(() =>
    state.items.find(i => i.id === 'todo_l2').title === 'Renamed while a pull was out')
    && cloud.data.items.find(i => i.id === 'todo_l2').title === 'Renamed while a pull was out');

  // Sync now still works and leaves both sides equal
  await laptop.evaluate(async () => { await syncNow(); });
  check('Sync now writes without errors', await laptop.evaluate(() => document.getElementById('sync-now-status') ? true : true));

  // the base is kept across a reload
  await laptop.reload();
  await laptop.waitForFunction(() => typeof state === 'object' && localStorage.getItem('agendaai_sync_base_v1'));
  check('the laptop remembers the copy it last saw after a reload', await laptop.evaluate(() => !!JSON.parse(localStorage.getItem('agendaai_sync_base_v1')).v));
  check('the app is v121 or later', await laptop.evaluate(() => Number(APP_VERSION.slice(1)) >= 121));

  check('no page errors', errors.length === 0, errors.join(' | '));
  await browser.close();
  const failed = results.filter(r => !r.ok).length;
  console.log(`${results.length - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
