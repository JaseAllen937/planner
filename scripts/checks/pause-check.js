// v122 focus pause checks (Nov 19: "we should add a pause button to the focus sessions").
// Run: node scripts/checks/pause-check.js [url] (needs Playwright with Chromium; a local http:// URL is steadier than file://). The page clock is controlled.
const { chromium } = require('playwright');
const path = require('path');
const APP = process.argv[2] && /^https?:/.test(process.argv[2]) ? process.argv[2] : 'file://' + path.resolve(process.argv[2] || path.join(__dirname, '..', '..', 'index.html'));
const results = [];
function check(name, ok, detail = '') { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ' :: ' + detail}`); }

async function open(browser, events, errors, signedIn = true) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  if (signedIn) await ctx.addInitScript(() => localStorage.setItem('agendaai_session',
    JSON.stringify({ access_token: 't', refresh_token: 'r', user_id: 'u1', email: 'j@x.com' })));
  let cloud = null;
  await ctx.route('**/*supabase.co/**', async route => {
    const req = route.request(), url = new URL(req.url()), m = req.method();
    const json = (status, body) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname.endsWith('/app_events') && m === 'POST') { events.push(JSON.parse(req.postData())); return json(201, []); }
    if (url.pathname.endsWith('/app_state')) {
      if (m === 'GET') return json(200, cloud ? [{ data: cloud.data, updated_at: cloud.updated_at }] : []);
      const body = JSON.parse(req.postData() || '{}');
      cloud = { data: body.data, updated_at: body.updated_at };
      return m === 'PATCH' ? json(200, [{ updated_at: body.updated_at }]) : route.fulfill({ status: 201, body: '' });
    }
    return m === 'GET' ? json(200, []) : json(201, []);
  });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(e.message));
  await page.clock.install({ time: new Date('2026-11-19T14:00:00') });
  await page.goto(APP);
  await page.waitForFunction(() => typeof state === 'object');
  await page.clock.pauseAt(new Date('2026-11-19T14:01:00'));   // time moves only when the checks move it
  await page.evaluate(() => { if (typeof closeSpaceSheet === 'function') try { closeSpaceSheet(); } catch (e) {} });
  return page;
}
const min = n => n * 60 * 1000;
const timer = page => page.$eval('#focus-timer', e => e.textContent);
const click = (page, id) => page.evaluate(i => document.getElementById(i).click(), id);

(async () => {
  const browser = await chromium.launch();
  const errors = [], events = [];
  const page = await open(browser, events, errors);

  // a normal session: 10 min, pause 5, 10 more
  await page.evaluate(() => startFocusSession(null));
  check('the session screen has a Pause button', (await page.$eval('#focus-pause-btn', e => e.textContent)) === 'Pause');
  await page.clock.runFor(min(10));
  check('the timer runs', (await timer(page)) === '10:00', await timer(page));
  await click(page, 'focus-pause-btn');
  check('Pause turns into Resume', (await page.$eval('#focus-pause-btn', e => e.textContent)) === 'Resume');
  check('it says paused', await page.$eval('#focus-paused-line', e => !e.hidden));
  await page.clock.runFor(min(5));
  check('the timer stands still while paused', (await timer(page)) === '10:00', await timer(page));
  await click(page, 'focus-tap-zone');
  check('a tap while paused isn\'t a lapse', (await page.$eval('#focus-count', e => e.textContent)) === '0');
  await click(page, 'focus-pause-btn');
  check('Resume picks up where it stopped', (await timer(page)) === '10:00' && (await page.$eval('#focus-pause-btn', e => e.textContent)) === 'Pause');
  await page.clock.runFor(min(10));
  check('the timer runs again after resume', (await timer(page)) === '20:00', await timer(page));
  await click(page, 'focus-tap-zone');
  check('a tap after resume is a lapse', (await page.$eval('#focus-count', e => e.textContent)) === '1');
  await click(page, 'focus-end-btn');
  const s1 = await page.evaluate(() => state.focusSessions[state.focusSessions.length - 1]);
  check('the saved session keeps its real start and end', Date.parse(s1.end) - Date.parse(s1.start) === min(25), JSON.stringify(s1));
  check('the saved session lists the pause', s1.pausedMin === 5 && s1.pauses.length === 1, JSON.stringify(s1.pauses));
  check('its length leaves out the pause (20 min)', await page.evaluate(s => Math.round(focusSessHours(s) * 60), s1) === 20);
  check('the lapse offset counts from the real start (20 min in, 25 min clock)', s1.lapseOffsets[0] === 25 * 60, JSON.stringify(s1.lapseOffsets));
  check('today\'s card counts 20 minutes', await page.evaluate(() => Math.round(todayFocusStats().totalHours * 60)) === 20);
  await page.evaluate(() => closeSpaceSheet());
  check('the detail page says the paused time', (await page.evaluate(id => { renderFocusDetail; const s = state.focusSessions.find(x => x.id === id);
    return document.createRange().createContextualFragment(renderFocusDetail(s) || '').textContent || ''; }, s1.id).catch(() => '')).includes('Paused 5m (not counted)')
    || (await page.evaluate(id => { const d = document.createElement('div'); d.innerHTML = renderFocusDetail(state.focusSessions.find(x => x.id === id)) || ''; return d.textContent; }, s1.id)).includes('Paused 5m (not counted)'));

  // the phone nudge: ended on pause, a new start on resume, the end under the resume's key
  const fe = events.filter(e => e.kind === 'focus_start' || e.kind === 'focus_end').map(e => [e.kind, e.focus_start]);
  check('the nudge sees: start, end at pause, start at resume, end', fe.length === 4 && fe[0][0] === 'focus_start' && fe[1][0] === 'focus_end'
        && fe[0][1] === fe[1][1] && fe[2][0] === 'focus_start' && fe[2][1] !== fe[0][1] && fe[3][0] === 'focus_end' && fe[3][1] === fe[2][1], JSON.stringify(fe));

  // ending while paused: it ends where the pause began
  await page.evaluate(() => startFocusSession(null));
  await page.clock.runFor(min(30));
  await click(page, 'focus-pause-btn');
  await page.clock.runFor(min(45));
  await click(page, 'focus-end-btn');
  const s2 = await page.evaluate(() => state.focusSessions[state.focusSessions.length - 1]);
  check('End while paused ends at the pause, 30 min, nothing paused counted', Date.parse(s2.end) - Date.parse(s2.start) === min(30) && !s2.pauses,
        JSON.stringify(s2));
  await page.evaluate(() => closeSpaceSheet());

  // under a minute of focus with a long pause isn't saved
  const before = await page.evaluate(() => state.focusSessions.length);
  await page.evaluate(() => startFocusSession(null));
  await page.clock.runFor(30 * 1000);
  await click(page, 'focus-pause-btn');
  await page.clock.runFor(min(20));
  await click(page, 'focus-pause-btn');
  await page.clock.runFor(20 * 1000);
  await click(page, 'focus-end-btn');
  check('50 seconds of focus around a 20 min pause isn\'t saved', (await page.evaluate(() => state.focusSessions.length)) === before);

  // a countdown (the wall stare) waits while paused and still runs its full length
  await page.evaluate(() => {
    state.focusTypes.push({ id: 'ft_wall', label: 'Wall stare', order: 99, countdownMin: 15 });
    state.focusLastType = 'ft_wall';
    saveState();
    startFocusSession(null);
  });
  await page.clock.runFor(min(5));
  await click(page, 'focus-pause-btn');
  await page.clock.runFor(min(30));
  check('a paused countdown doesn\'t finish', await page.evaluate(() => !!state.activeFocus));
  check('its time left stands still', (await timer(page)) === '10:00', await timer(page));
  await click(page, 'focus-pause-btn');
  await page.clock.runFor(min(9));
  check('after resume it counts down again', (await timer(page)) === '1:00', await timer(page));
  await page.clock.runFor(min(1) + 2000);
  const s3 = await page.evaluate(() => state.focusSessions[state.focusSessions.length - 1]);
  check('it saves at its full 15 minutes of focus', await page.evaluate(() => !state.activeFocus) && s3.countdownMin === 15
        && Math.round((Date.parse(s3.end) - Date.parse(s3.start)) / 60000) === 45 && s3.pausedMin === 30, JSON.stringify(s3));

  // a reload while paused comes back paused
  await page.evaluate(() => { const t = state.focusTypes.find(x => !x.countdownMin); state.focusLastType = t ? t.id : null; saveState(); startFocusSession(null); });
  await page.clock.runFor(min(12));
  await click(page, 'focus-pause-btn');
  // Chromium commits local storage to disk a moment after a write; a reload in the same instant can read the copy from
  // before it (the page then starts fresh, as on a new device). A person never reloads within a second of a tap.
  await new Promise(r => setTimeout(r, 1500));
  await page.reload();
  await page.waitForFunction(() => typeof state === 'object');
  await page.clock.runFor(min(3));
  await page.evaluate(() => refreshFocusOverlayDynamic());
  check('after a reload it\'s still paused at 12:00', (await timer(page)) === '12:00' && (await page.$eval('#focus-pause-btn', e => e.textContent)) === 'Resume',
        await timer(page));
  const card = await page.evaluate(() => { renderFocusCard(); const w = document.getElementById('focus-card-wrap');
    return w ? w.textContent.replace(/\s+/g, ' ') : '(no focus card on this page)'; });
  check('the Today card says paused', / · paused /.test(card + ' ') && card.includes('Open Paused Session'), card);

  // left paused for hours: the "when did you stop?" sheet offers the moment it was paused
  await page.clock.runFor(min(200));
  await page.evaluate(() => checkForgottenFocus());
  const def = await page.$eval('#focus-forgot-end', e => e.value).catch(() => '');
  check('left paused, the sheet offers the time it was paused', def.endsWith('T14:') === false && def === await page.evaluate(() => focusLocalInputValue(Date.parse(state.activeFocus.pausedAt))), def);
  await page.click('#focus-forgot-save');
  const s4 = await page.evaluate(() => state.focusSessions[state.focusSessions.length - 1]);
  const kept = (Date.parse(s4.end) - Date.parse(s4.start)) / 60000;   // the sheet picks whole minutes
  check('saving it keeps the 12 minutes before the pause, none of the pause', kept > 11 && kept <= 12 && !s4.pauses, JSON.stringify(s4));

  check('the app is v122 or later', await page.evaluate(() => Number(APP_VERSION.slice(1)) >= 122));
  check('no page errors', errors.length === 0, errors.join(' | '));
  await browser.close();
  const failed = results.filter(r => !r).length;
  console.log(`${results.length - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
