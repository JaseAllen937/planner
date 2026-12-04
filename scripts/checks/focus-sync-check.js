// v126 focus sessions across devices (Dec 1, Jase: "the focus session syncing from phone to computer is messed up and
// cooking my sessions. Had one from 10-12 and saved it but my phone made it pop up causing it to resave later it should
// auto end on phone if saved on computer"). Run: node scripts/checks/focus-sync-check.js http://127.0.0.1:8790/index.html
const { chromium } = require('playwright');
const path = require('path');
const APP = process.argv[2] && /^https?:/.test(process.argv[2]) ? process.argv[2] : 'file://' + path.resolve(process.argv[2] || path.join(__dirname, '..', '..', 'index.html'));
const REFUSE_PATCH = false;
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

const results = [];
function check(name, ok, detail = '') { results.push({ name, ok }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ' :: ' + detail}`); }
const toastText = page => page.evaluate(() => document.getElementById('toast').textContent);
const overlayOpen = page => page.evaluate(() => focusOverlay.classList.contains('open'));
const sessions = page => page.evaluate(() => state.focusSessions.map(f => f.start + '|' + f.end).sort());
// a pull the way the app does one when the copy in the cloud moved: write safely, merging what's new
const pull = page => page.evaluate(async () => { if (_syncTimer) clearTimeout(_syncTimer); _pendingPush = true; await _doPush(); });

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const computer = await device(browser, 'computer', errors);
  const phone = await device(browser, 'phone', errors);

  // 1. Dec 1, Jase: "Had one from 10-12 and saved it but my phone made it pop up causing it to resave later it should
  //    auto end on phone if saved on computer". Started on the computer; the phone has it running too.
  const start = new Date(Date.now() - 2 * 3600e3).toISOString();
  await change(computer, a => { state.activeFocus = { start: a, type: state.focusLastType, lapses: 0, lapseOffsets: [] }; }, start);
  await pull(phone);
  check('the phone has the session running', (await phone.evaluate(() => state.activeFocus && state.activeFocus.start)) === start);
  // the computer saves it
  await computer.evaluate(async () => { endFocusSession(); if (_syncTimer) clearTimeout(_syncTimer); await _doPush(); });
  check('the computer saved one session and ended it', (await sessions(computer)).length === 1 && await computer.evaluate(() => state.activeFocus === null));
  await new Promise(r => setTimeout(r, 50));
  // after that, the phone (still showing it) touches its copy: the "still going?" check, a newer save than the computer's
  await phone.evaluate(() => { state.activeFocus.stillGoingAt = new Date().toISOString(); saveState(); if (_syncTimer) clearTimeout(_syncTimer);
    openFocusOverlay(); document.getElementById('toast').textContent = ''; });
  await pull(phone);
  check('the phone ends it when it hears, even with its own change to it', await phone.evaluate(() => state.activeFocus === null));
  check('the phone closes the focus screen', !(await overlayOpen(phone)));
  check('the phone says it was saved on the other device', (await toastText(phone)) === 'That focus session was saved on your other device', await toastText(phone));
  await pull(computer);
  check('it never comes back on the computer', await computer.evaluate(() => state.activeFocus === null) && (await sessions(computer)).length === 1);
  check('the cloud has one session and nothing running', cloud.data.activeFocus === null && cloud.data.focusSessions.length === 1);

  // 2. The phone opens later with the old running copy still on it: the focus screen never pops up, it just ends.
  const start2 = new Date(Date.now() - 90 * 60e3).toISOString();
  await change(computer, a => { state.activeFocus = { start: a, type: state.focusLastType, lapses: 0, lapseOffsets: [] }; }, start2);
  await pull(phone);
  const phoneCopy = await phone.evaluate(() => localStorage.getItem(STORAGE_KEY));
  await computer.evaluate(async () => { endFocusSession(); if (_syncTimer) clearTimeout(_syncTimer); await _doPush(); });
  await phone.evaluate(c => { localStorage.setItem(STORAGE_KEY, c); localStorage.removeItem('agendaai_synced_at'); }, phoneCopy);
  await phone.context().addInitScript(() => {   // watches from the very first moment, before the app's own script runs
    new MutationObserver(recs => { for (const r of recs) if (r.target.id === 'focus-overlay' && r.target.classList.contains('open')) window.__focusOpened = true; })
      .observe(document, { subtree: true, attributes: true, attributeFilter: ['class'] });
  });
  await phone.reload();
  await phone.waitForFunction(() => localStorage.getItem('agendaai_synced_at'), null, { timeout: 15000 });
  const openedEarly = await phone.evaluate(() => !!window.__focusOpened);
  await phone.waitForFunction(() => localStorage.getItem('agendaai_synced_at'), null, { timeout: 15000 });
  await new Promise(r => setTimeout(r, 300));
  check('opening the phone with a stale running copy: the focus screen waits for the pull', !openedEarly);
  check('and after the pull nothing is running and nothing pops up', await phone.evaluate(() => state.activeFocus === null) && !(await overlayOpen(phone)));
  // a session still running in the cloud opens right after the pull (not 6 seconds later)
  const startR = new Date(Date.now() - 5 * 60e3).toISOString();
  await change(computer, a => { state.activeFocus = { start: a, type: state.focusLastType, lapses: 0, lapseOffsets: [] }; }, startR);
  await pull(phone);
  await phone.evaluate(() => localStorage.removeItem('agendaai_synced_at'));
  await phone.reload();
  await phone.waitForFunction(() => localStorage.getItem('agendaai_synced_at'), null, { timeout: 15000 });
  await new Promise(r => setTimeout(r, 800));
  check('a session still running opens right after the pull', await overlayOpen(phone));
  await computer.evaluate(async () => { window.confirm = () => true; discardFocusSession(); if (_syncTimer) clearTimeout(_syncTimer); await _doPush(); });
  await pull(phone);
  check('still two sessions, no third', (await sessions(phone)).length === 2 && cloud.data.focusSessions.length === 2, JSON.stringify(await sessions(phone)));

  // 3. Both devices end the same session before hearing from each other: one session stays (the first save)
  const start3 = new Date(Date.now() - 60 * 60e3).toISOString();
  await change(computer, a => { state.activeFocus = { start: a, type: state.focusLastType, lapses: 0, lapseOffsets: [] }; }, start3);
  await pull(phone);
  await computer.evaluate(() => { finishFocusSession(new Date(Date.now() - 20 * 60e3), false); if (_syncTimer) clearTimeout(_syncTimer); });
  await phone.evaluate(() => { finishFocusSession(new Date(), false); if (_syncTimer) clearTimeout(_syncTimer); });
  await computer.evaluate(async () => { await _doPush(); });
  await pull(phone);
  await pull(computer);
  const s3p = (await sessions(phone)).filter(x => x.startsWith(start3)), s3c = (await sessions(computer)).filter(x => x.startsWith(start3));
  check('a session saved on both devices is one session on both', s3p.length === 1 && s3c.length === 1 && s3p[0] === s3c[0], JSON.stringify([s3p, s3c]));
  check('the one kept is the first save (the earlier end)', s3p.length === 1 && Date.parse(s3p[0].split('|')[1]) < Date.now() - 15 * 60e3, JSON.stringify(s3p));

  // 4. Discarded on the computer: the phone ends it too, and says ended (not saved)
  const start4 = new Date(Date.now() - 30 * 60e3).toISOString();
  await change(computer, a => { state.activeFocus = { start: a, type: state.focusLastType, lapses: 0, lapseOffsets: [] }; }, start4);
  await pull(phone);
  await computer.evaluate(async () => { window.confirm = () => true; discardFocusSession(); if (_syncTimer) clearTimeout(_syncTimer); await _doPush(); });
  await new Promise(r => setTimeout(r, 50));
  await phone.evaluate(() => { state.activeFocus.lapses = 1; saveState(); if (_syncTimer) clearTimeout(_syncTimer); document.getElementById('toast').textContent = ''; });
  await pull(phone);
  check('discarded on the computer: the phone ends it, nothing saved', await phone.evaluate(a => state.activeFocus === null && !state.focusSessions.some(f => f.start === a), start4));
  check('and says it was ended on the other device', (await toastText(phone)) === 'That focus session was ended on your other device', await toastText(phone));

  // 5. A session running on the phone keeps running through the computer's other changes
  const start5 = new Date(Date.now() - 10 * 60e3).toISOString();
  await change(phone, a => { state.activeFocus = { start: a, type: state.focusLastType, lapses: 0, lapseOffsets: [] }; }, start5);
  await pull(computer);
  await change(computer, () => { state.items.push({ id: 'x1', title: 'Unrelated', trackCompletion: true, date: todayDate(), notes: '', created_at: new Date().toISOString() }); });
  await pull(phone);
  check('a session still running is never ended by other changes', await phone.evaluate(a => state.activeFocus && state.activeFocus.start === a, start5));
  await phone.evaluate(() => { for (let i = 0; i < 40; i++) state.meta.focusEnded['2026-01-01T00:' + String(i).padStart(2, '0') + ':00.000Z'] = '2026-01-02T00:00:00.000Z'; saveStateLocalOnly(); });
  await change(computer, () => { state.items.push({ id: 'x2', title: 'Another', trackCompletion: true, date: todayDate(), notes: '', created_at: new Date().toISOString() }); });
  await pull(phone);
  check('the ended list stays short (the 30 newest)', await phone.evaluate(a => { const m = state.meta.focusEnded || {}; return Object.keys(m).length === 30; }));

  // 6. A session ended on a device too old to mark it (before v126): its saved copy ends it here too
  const start6 = new Date(Date.now() - 50 * 60e3).toISOString();
  await change(computer, a => { state.activeFocus = { start: a, type: state.focusLastType, lapses: 0, lapseOffsets: [] }; }, start6);
  await pull(phone);
  await new Promise(r => setTimeout(r, 30));
  await change(computer, a => { state.focusSessions.push({ id: 'old_save', date: todayDate(), start: a, end: new Date().toISOString(), lapses: 0, lapseOffsets: [] }); state.activeFocus = null; }, start6);
  await new Promise(r => setTimeout(r, 30));
  await phone.evaluate(() => { state.activeFocus.lapses = 2; saveState(); if (_syncTimer) clearTimeout(_syncTimer); });
  await pull(phone);
  check('saved by an older version (no mark): it still ends here', await phone.evaluate(() => state.activeFocus === null));

  // 7. Under a minute on the computer (dropped, nothing saved): it ends here too
  const start7 = new Date(Date.now() - 30e3).toISOString();
  await change(computer, a => { state.activeFocus = { start: a, type: state.focusLastType, lapses: 0, lapseOffsets: [] }; }, start7);
  await pull(phone);
  await computer.evaluate(async () => { endFocusSession(); if (_syncTimer) clearTimeout(_syncTimer); await _doPush(); });
  await new Promise(r => setTimeout(r, 30));
  await phone.evaluate(() => { state.activeFocus.lapses = 1; saveState(); if (_syncTimer) clearTimeout(_syncTimer); });
  await pull(phone);
  check('ended under a minute on the computer (nothing saved): it ends here too', await phone.evaluate(a => state.activeFocus === null && !state.focusSessions.some(f => f.start === a), start7));
  check('the app is v126 or later', await phone.evaluate(() => Number(APP_VERSION.slice(1)) >= 126));
  check('no page errors', errors.length === 0, errors.join(' | '));
  const failed = results.filter(r => !r.ok).length;
  console.log(`${results.length - failed}/${results.length} passed`);
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
