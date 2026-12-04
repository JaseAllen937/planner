// v123 Upcoming calendar checks (Nov 29: "make my upcoming page built like google calendar. Make it to where it fills
// in the day and forces me to track how my day is spent each time and more visual"; "guesses and I can adjust").
// Run: node scripts/checks/upcoming-check.js [url] (needs Playwright with Chromium; a local http:// URL is steadier).
const { chromium } = require('playwright');
const path = require('path');
const APP = process.argv[2] && /^https?:/.test(process.argv[2]) ? process.argv[2] : 'file://' + path.resolve(process.argv[2] || path.join(__dirname, '..', '..', 'index.html'));
const results = [];
function check(name, ok, detail = '') { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ' :: ' + detail}`); }
const NOW = '2026-11-29T19:30:00';
const SINCE = new Date('2026-11-29T08:00:00').getTime();

async function open(browser, net, errors, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addInitScript(([since, signed]) => {
    if (signed) localStorage.setItem('agendaai_session', JSON.stringify({ access_token: 't', refresh_token: 'r', user_id: 'u1', email: 'j@x.com' }));
    localStorage.setItem('agendaai_timelog_since_v1', String(since));
  }, [SINCE, opts.signedIn !== false]);
  let cloud = null;
  await ctx.route('**/*supabase.co/**', async route => {
    const req = route.request(), url = new URL(req.url()), m = req.method();
    const json = (status, body) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname.endsWith('/app_events') && m === 'POST') { const ev = JSON.parse(req.postData()); if (net.refuseSave && ev.kind === 'save') { net.refused = (net.refused || 0) + 1; return json(400, { message: 'violates check constraint' }); } net.events.push(ev); return json(201, []); }
    if (url.pathname.endsWith('/time_guesses')) { net.guessGets++; return net.guessStatus ? json(net.guessStatus, { message: 'no table' }) : json(200, net.guesses); }
    if (url.pathname.endsWith('/agent_inbox')) {
      if (m === 'GET' && url.search.includes('status=eq.rejected')) {
        const ops = decodeURIComponent(url.search).match(/op=in\.\(([^)]*)\)/);
        return json(200, ops && ops[1].split(',').includes('log_time') ? net.retry.splice(0) : []);
      }
      if (m === 'GET') return json(200, url.search.includes('status=eq.pending') ? net.inbox.splice(0) : []);
      net.patches.push(JSON.parse(req.postData() || '{}')); return json(200, []);
    }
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
  await page.clock.install({ time: new Date(NOW) });
  await page.goto(APP);
  await page.waitForFunction(() => typeof state === 'object' && typeof renderUpcoming === 'function');
  await page.clock.pauseAt(new Date('2026-11-29T19:30:30'));
  await page.evaluate(() => { try { closeSpaceSheet(); } catch (e) {} document.querySelectorAll('.modal.open').forEach(m => m.classList.remove('open')); });
  return page;
}
// Sunday Nov 29: slept 1:50 to 9:14, School 11:30 to 1:00, Calc run (event) 2:00 to 3:30, Family logged 3:30 to 5:00,
// a study to-do suggested at 8 PM, an all-day event, a to-do with no time.
async function seed(page) {
  await page.evaluate(() => {
    if (!state.focusTypes.some(t => t.id === 'ft_school')) state.focusTypes.push({ id: 'ft_school', label: 'School', color: 'blue', order: 9, archived: false });
    ensureDailyState('2026-11-28').bedtime = '01:50';
    ensureDailyState('2026-11-29').wake_time = '09:14';
    computeAndStoreHoursSlept('2026-11-29');
    state.focusSessions.push({ id: 'fs1', start: new Date('2026-11-29T11:30:00').toISOString(), end: new Date('2026-11-29T13:00:00').toISOString(),
      type: 'ft_school', done: 'CSCI ch 6-7', date: '2026-11-29', lapses: 0 });
    state.items.push({ id: 'ev1', title: 'Calc final: timed practice run', trackCompletion: false, date: '2026-11-29', time: '14:00', duration: 1.5, priority: 'high', createdAt: new Date().toISOString() });
    state.items.push({ id: 'st1', title: 'CSCI ch 9 I/O', trackCompletion: true, date: '2026-11-29', suggestTime: '20:00', suggestMin: 90, notes: '(Plan: CSCI. Movable.)', createdAt: new Date().toISOString() });
    state.items.push({ id: 'ad1', title: 'Virginia trip', trackCompletion: false, date: '2026-11-29', time: null, createdAt: new Date().toISOString() });
    state.items.push({ id: 'td1', title: 'List Calc weak spots', trackCompletion: true, date: '2026-11-29', createdAt: new Date().toISOString() });
    state.timeLog.push({ id: 'tl1', start: new Date('2026-11-29T15:30:00').toISOString(), end: new Date('2026-11-29T17:00:00').toISOString(), cat: 'family', note: 'leftovers', by: 'jase', createdAt: new Date().toISOString() });
    saveState(); render();
  });
}
const gaps = page => page.evaluate(() => upAskQueue().map(g => [new Date(g.start).toTimeString().slice(0, 5), new Date(g.end).toTimeString().slice(0, 5)]));
const sheetOpen = page => page.$eval('#gap-sheet', e => e.classList.contains('open'));
const sheetText = page => page.$eval('#gap-panel', e => e.textContent.replace(/\s+/g, ' '));

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const net = { events: [], guesses: [], guessGets: 0, guessStatus: 0, inbox: [], patches: [], retry: [] };
  const page = await open(browser, net, errors);
  await seed(page);
  await page.evaluate(() => { closeGapSheet(false); switchTab('upcoming'); upView = 'day'; upDate = null; renderUpcoming(); });

  // the calendar
  check('Upcoming opens as a calendar with Day / 3 Day / Week / Month / List', (await page.$$eval('.up-view', b => b.map(x => x.textContent))).join(',') === 'Day,3 Day,Week,Month,List');
  check('the day runs 6 AM to 6 AM', (await page.evaluate(() => [new Date(upDayStart('2026-11-29')).getHours(), new Date(upDayEnd('2026-11-29')).getDate()])).join() === '6,30');
  const blocks = await page.$$eval('.up-col .up-blk', b => b.map(x => [x.className, x.textContent.replace(/\s+/g, ' ').trim()]));
  const has = (cls, txt) => blocks.some(([c, t]) => c.includes(cls) && t.includes(txt));
  check('sleep fills in from the sleep log, with the whole night', has('up-k-sleep', '7h 24m · bed 1:50am, up 9:14am'), JSON.stringify(blocks));
  check('a focus session fills in as its type, with what got done', has('up-k-focus', 'School') && has('up-k-focus', 'CSCI ch 6-7'));
  check('an event shows as a must, glowing, with its priority', has('up-k-event', 'Calc final') && has('up-k-event', 'High'));
  check('logged time shows as its category with his words', has('up-k-entry', 'Family') && has('up-k-entry', 'leftovers'));
  check('the plan ahead is dashed (a suggested study time)', has('up-k-plan', 'CSCI ch 9 I/O') && has('up-k-plan', 'Suggested 8pm'));
  check('untracked time is striped and asks', blocks.filter(([c]) => c.includes('up-gap')).length === 3, JSON.stringify(blocks.filter(([c]) => c.includes('up-gap'))));
  check('things with no time sit in the No time row', (await page.$$eval('.up-allday .up-chip', b => b.map(x => x.textContent))).join('|') === 'Virginia trip|List Calc weak spots');
  check('the now line is drawn on today', await page.$('.up-col.is-today .up-now') !== null);
  const sofar = await page.$eval('.up-sofar', e => e.textContent.replace(/\s+/g, ' '));
  check('today so far counts hours: tracked and to fill in', sofar.includes('11h 54m tracked') && sofar.includes('5h 47m to fill in'), sofar);
  check('the legend counts the whole night on the morning he woke up', sofar.includes('Sleep 7h 24m') && sofar.includes('School 1h 30m') && sofar.includes('Family 1h 30m') && sofar.includes('Events 1h 30m'), sofar);
  check('time before v123 started here is not counted as to fill in', await page.evaluate(() => {
    const k = UP_SINCE_KEY, was = localStorage.getItem(k);
    localStorage.setItem(k, String(Date.now()));
    const r = upSoFar(todayDate());
    localStorage.setItem(k, was);
    return r.open === 0 && r.bar.some(b => b.label === 'Not tracked yet');
  }));
  check('a hole under 15 minutes is never striped or asked', await page.evaluate(() => {
    const d = '2026-11-20', keep = state.timeLog;
    state.timeLog = keep.concat([
      { id: 'h1', start: new Date(upDayStart(d)).toISOString(), end: new Date(d + 'T12:00:00').toISOString(), cat: 'school', by: 'jase' },
      { id: 'h2', start: new Date(d + 'T12:10:00').toISOString(), end: new Date(upDayEnd(d)).toISOString(), cat: 'rest', by: 'jase' }]);
    const g = upGaps(d, upDayEnd(d) + 1);
    state.timeLog = keep;
    return g.length === 0;
  }));
  check('logged time wins over an event at the same time in the hours', await page.evaluate(() => {
    const d = '2026-11-20', keepL = state.timeLog, keepI = state.items;
    state.items = keepI.concat([{ id: 'ev20', title: 'Club meeting', date: d, time: '10:00', duration: 1 }]);
    state.timeLog = keepL.concat([{ id: 'h3', start: new Date(d + 'T10:00:00').toISOString(), end: new Date(d + 'T11:00:00').toISOString(), cat: 'friends', by: 'assistant' }]);
    const r = upSoFar(d);
    state.timeLog = keepL; state.items = keepI;
    return r.totals.some(t => t.label === 'Friends' && t.ms === 3600000) && !r.totals.some(t => t.label === 'Events');
  }));
  check('a focus session wins over logged sleep at the same time in the hours', await page.evaluate(() => {
    const d = '2026-11-20', keepD = state.daily_state, keepF = state.focusSessions;
    state.daily_state = keepD.filter(x => x.date !== d && x.date !== '2026-11-21').concat([{ date: d, bedtime: '23:00' }, { date: '2026-11-21', wake_time: '07:00' }]);
    state.focusSessions = asArray(keepF).concat([{ id: 'fz', type: 'school', start: new Date(d + 'T23:00:00').toISOString(), end: new Date('2026-11-21T00:00:00').toISOString() }]);
    const r = upSoFar('2026-11-21');   // the night counts on the morning he woke up
    state.daily_state = keepD; state.focusSessions = keepF;
    const sleep = r.totals.find(t => t.label === 'Sleep');
    return !!sleep && sleep.ms === 7 * 3600000;
  }));
  check('the day before ends at that bedtime: its hours leave that night out', await page.evaluate(() => {
    const sf = upSoFar('2026-11-28', Date.now());
    const total = sf.bar.reduce((n, x) => n + x.ms, 0);
    return total === Date.parse(new Date('2026-11-29T01:50:00').toISOString()) - upDayStart('2026-11-28')
      && !sf.totals.some(x => x.label === 'Sleep');
  }));
  check('that night still draws on the day before, marked as counting on the morning', await page.evaluate(() =>
    upSegments('2026-11-28').some(s => s.kind === 'sleep' && s.sub === 'Bed 1:50am · counts on Sun'
      && s.start === Date.parse(new Date('2026-11-29T01:50:00').toISOString()) && s.end === upDayEnd('2026-11-28'))));
  check('the night is still time accounted for, so it is never asked about', await page.evaluate(() =>
    !upGaps('2026-11-28', Date.now()).some(g => g.end > Date.parse(new Date('2026-11-29T01:50:00').toISOString()))));
  check('no percentages anywhere on the calendar', !(await page.$eval('#tab-upcoming', e => e.textContent)).includes('%'));
  check('gaps before v123 started here are not asked (from 8 AM)', JSON.stringify(await gaps(page)) === JSON.stringify([['09:14', '11:30'], ['13:00', '14:00'], ['17:00', '19:30']]), JSON.stringify(await gaps(page)));

  // views
  await page.click('[data-up-view="week"]');
  check('Week shows 7 days', (await page.$$('.up-col')).length === 7);
  await page.click('[data-up-view="3day"]');
  check('3 Day shows 3 days', (await page.$$('.up-col')).length === 3);
  await page.click('[data-up-act="next"]');
  check('the arrows move by the view (3 days)', await page.evaluate(() => upDate) === '2026-12-02');
  await page.click('[data-up-act="today"]');
  await page.click('[data-up-view="list"]');
  check('List keeps the old Upcoming list', (await page.$('#upcoming-wrap .upcoming-group')) !== null);
  await page.click('[data-up-view="month"]');
  check('Month opens the Calendar tab', await page.evaluate(() => document.getElementById('tab-calendar').classList.contains('active')));
  await page.evaluate(() => { switchTab('upcoming'); upView = 'day'; renderUpcoming(); });

  // the sheet on open
  net.guesses = [{ id: 'g1', start_at: new Date('2026-11-29T13:00:00').toISOString(), end_at: new Date('2026-11-29T14:00:00').toISOString(), cat: 'meals', note: 'lunch', why: 'You logged a meal around now on 4 of the last 7 days' }];
  await page.evaluate(() => { _guessAt = 0; upOnOpen(); });
  await page.clock.runFor(3000);
  check('opening the app asks about the first gap', await sheetOpen(page) && (await sheetText(page)).includes('GAP 1 OF 3') && (await sheetText(page)).includes('9:14am to 11:30am'), await sheetText(page));
  check('Save waits for a pick', await page.$eval('.gap-save', b => b.disabled));
  await page.click('.gap-cat[data-cat="routine"]');
  await page.fill('#gap-note', 'morning stack');
  await page.click('.gap-save');
  const e1 = await page.evaluate(() => timeLogLive().find(x => x.note === 'morning stack'));
  check('an answer is saved as his logged time', e1 && e1.cat === 'routine' && e1.by === 'jase' && new Date(e1.start).getHours() === 9, JSON.stringify(e1));
  check('the next gap comes up right after', await sheetOpen(page) && (await sheetText(page)).includes('1pm to 2pm'), await sheetText(page));
  check('a bot guess shows with its reason', (await sheetText(page)).includes('Yes, Meals: lunch') && (await sheetText(page)).includes('4 of the last 7 days'));
  await page.click('.gap-guess');
  const e2 = await page.evaluate(() => timeLogLive().find(x => x.guess === 'g1'));
  check('one tap on the guess saves it as his answer', e2 && e2.cat === 'meals' && e2.note === 'lunch' && e2.by === 'jase', JSON.stringify(e2));
  check('the last gap is the one going on now (to now)', (await sheetText(page)).includes('5pm to now'), await sheetText(page));
  await page.selectOption('#gap-split-at', String(new Date('2026-11-29T18:15:00').getTime()));
  check('splitting shows the first part', (await sheetText(page)).includes('5pm to 6:15pm'), await sheetText(page));
  await page.click('.gap-cat[data-cat="phone"]');
  await page.click('.gap-save');
  check('the rest of a split gap is asked next', await sheetOpen(page) && (await sheetText(page)).includes('6:15pm to'), await sheetText(page));
  await page.click('[data-gap-act="unknown"]');
  const unk = await page.evaluate(() => timeLogLive().find(x => x.cat === 'unknown'));
  check('"I don\'t remember" saves it as Unknown', !!unk && new Date(unk.start).getHours() === 18);
  check('when nothing is left, the sheet goes away', !(await sheetOpen(page)) && (await gaps(page)).length === 0);
  check('the calendar has no striped time left', (await page.$$('.up-col .up-gap')).length === 0);

  // Not now, then the next open
  await page.clock.runFor(30 * 60 * 1000);    // 8:00 PM: the sheet asked on its own once 15 minutes had gone by
  check('a new gap gets asked on its own once it reaches 15 minutes', await sheetOpen(page) && (await sheetText(page)).includes('to now'), await sheetText(page));
  await page.click('.gap-cat[data-cat="rest"]');
  await page.click('.gap-save');
  const live = await page.evaluate(() => timeLogLive().find(x => x.cat === 'rest'));
  check('an answer to a gap still going on runs to when he answered', live && Date.parse(live.end) >= new Date('2026-11-29T20:00:00').getTime(), JSON.stringify(live));
  await page.clock.runFor(20 * 60 * 1000);
  check('the next gap starts where that answer ended', await sheetOpen(page) && (await sheetText(page)).includes('8pm to now'), await sheetText(page));
  await page.click('[data-gap-act="later"]');
  await page.evaluate(() => maybeAskGaps(false));
  check('"Not now" keeps it closed until the app is opened again', !(await sheetOpen(page)));
  await page.evaluate(() => upOnOpen());
  await page.clock.runFor(3000);
  check('the next open asks again', await sheetOpen(page));
  await page.evaluate(() => closeGapSheet(true));

  // never over a running focus session or the morning log
  await page.evaluate(() => { gapSnoozed = false; startFocusSession(null); });
  await page.evaluate(() => maybeAskGaps(false));
  check('never during a running focus session', !(await sheetOpen(page)));
  const queued = await page.evaluate(() => { state.activeFocus.start = new Date(Date.now() - 2 * 60000).toISOString(); document.querySelectorAll('.modal.open').forEach(m => m.classList.remove('open')); maybeAskGaps(false); return upAskQueue().length; });
  check('never during a running focus session, even with its screen closed and a gap waiting', queued >= 1 && !(await sheetOpen(page)), `queue ${queued}`);
  check('a running session counts as accounted for', await page.evaluate(() => upAskQueue().every(g => g.end <= Date.parse(state.activeFocus.start))));
  await page.evaluate(() => { const b = document.getElementById('focus-end-btn'); if (b) b.click(); document.querySelectorAll('.modal.open').forEach(m => m.classList.remove('open')); });

  // edit and delete logged time
  await page.evaluate(() => { closeGapSheet(false); switchTab('upcoming'); upView = 'day'; upDate = null; renderUpcoming(); });
  await page.evaluate(() => document.querySelector('.up-k-entry[data-id="tl1"]').click());
  check('tapping logged time opens it to change', await sheetOpen(page) && (await sheetText(page)).includes('LOGGED TIME') && (await page.$eval('.gap-cat.on', b => b.dataset.cat)) === 'family');
  await page.click('.gap-cat[data-cat="friends"]');
  await page.click('.gap-cat[data-cat="family"]');   // v128: a second tap adds; taking the first off makes the next one count
  await page.click('.gap-save');
  check('a change is saved', await page.evaluate(() => { const r = timeLogLive().find(x => x.id === 'tl1'); return r.cat === 'friends' && !r.tags; }));
  await page.evaluate(() => document.querySelector('.up-k-entry[data-id="tl1"]').click());
  await page.click('[data-gap-act="delete"]');
  check('a delete is kept as deleted (tombstone)', await page.evaluate(() => !timeLogLive().some(x => x.id === 'tl1') && !!state.meta.tombstones['timeLog:tl1']));

  // merge: two devices' answers both survive; a delete stays deleted
  const merged = await page.evaluate(() => {
    const local = JSON.parse(JSON.stringify(state));
    const remote = JSON.parse(JSON.stringify(state));
    local.timeLog.push({ id: 'phoneA', start: '2026-11-28T15:00:00.000Z', end: '2026-11-28T16:00:00.000Z', cat: 'school', note: '', by: 'jase', createdAt: '2026-11-29T20:00:00.000Z' });
    remote.timeLog.push({ id: 'laptopB', start: '2026-11-28T16:00:00.000Z', end: '2026-11-28T17:00:00.000Z', cat: 'meals', note: '', by: 'jase', createdAt: '2026-11-29T20:01:00.000Z' });
    remote.timeLog.push({ id: 'tl1', start: '2026-11-29T20:30:00.000Z', end: '2026-11-29T22:00:00.000Z', cat: 'family', note: 'stale', by: 'jase', createdAt: '2026-11-29T10:00:00.000Z' });
    const m = mergeStates(local, remote, null);
    return m.timeLog.map(x => x.id);
  });
  check('two devices\' answers both survive a merge', merged.includes('phoneA') && merged.includes('laptopB'), JSON.stringify(merged));
  check('a deleted answer stays deleted after a merge', !merged.includes('tl1'));
  check('timeLog is a registered merge collection', await page.evaluate(() => MERGE_COLLECTIONS.some(c => c.key === 'timeLog')));
  check('an older copy with no timeLog gets one on load', await page.evaluate(() => { const o = JSON.parse(JSON.stringify(state)); delete o.timeLog; return Array.isArray(ensureShape(o).timeLog); }));
  check('paused time inside a focus session is not counted as accounted for', await page.evaluate(() => {
    const segs = upFocusPieces('2026-11-27T11:00:00.000Z', '2026-11-27T13:00:00.000Z', [{ from: '2026-11-27T12:00:00.000Z', to: '2026-11-27T12:20:00.000Z' }]);
    return segs.length === 2 && segs[0][1] === Date.parse('2026-11-27T12:00:00.000Z') && segs[1][0] === Date.parse('2026-11-27T12:20:00.000Z');
  }));

  // the Hub logs time through the inbox
  const day = '2026-11-28';
  net.inbox.push({ op_id: '11111111-1111-4111-8111-111111111111', op: 'log_time', source: 'assistant', created_at: new Date().toISOString(),
    payload: { start: new Date(day + 'T18:00:00').toISOString(), end: new Date(day + 'T21:00:00').toISOString(), cat: 'friends', note: 'watched the game with Kai' } });
  net.inbox.push({ op_id: '22222222-2222-4222-8222-222222222222', op: 'log_time', source: 'assistant', created_at: new Date().toISOString(),
    payload: { start: new Date(day + 'T20:00:00').toISOString(), end: new Date(day + 'T22:00:00').toISOString(), cat: 'phone' } });
  net.inbox.push({ op_id: '33333333-3333-4333-8333-333333333333', op: 'log_time', source: 'assistant', created_at: new Date().toISOString(),
    payload: { start: new Date('2026-11-30T09:00:00').toISOString(), end: new Date('2026-11-30T10:00:00').toISOString(), cat: 'school' } });
  await page.evaluate(() => applyAgentInbox());
  await page.clock.runFor(500);
  const hubEntry = await page.evaluate(() => timeLogLive().find(x => x.id === '11111111-1111-4111-8111-111111111111'));
  check('the Hub\'s logged time lands, marked as from the Hub', hubEntry && hubEntry.by === 'assistant' && hubEntry.note === 'watched the game with Kai', JSON.stringify(hubEntry));
  const notes = Object.fromEntries(net.patches.map(p => [p.status + ':' + (p.note || ''), 1]));
  check('time already filled in is turned away', !!notes['rejected:time already filled in'], JSON.stringify(net.patches));
  check('time in the future is turned away', !!notes['rejected:ends in the future'], JSON.stringify(net.patches));
  net.patches.length = 0;
  net.inbox.push({ op_id: '44444444-4444-4444-8444-444444444444', op: 'delete_time', source: 'assistant', created_at: new Date().toISOString(),
    payload: { entry_id: '11111111-1111-4111-8111-111111111111' } });
  await page.evaluate(() => { _inboxRunning = false; return applyAgentInbox(); });
  await page.clock.runFor(500);
  check('Undo from the Hub takes it back', await page.evaluate(() => !timeLogLive().some(x => x.id === '11111111-1111-4111-8111-111111111111')));
  // a change from the Hub swaps the entry for its changed copy in one step
  net.patches.length = 0;
  net.inbox.push({ op_id: '66666666-6666-4666-8666-666666666666', op: 'log_time', source: 'assistant', created_at: new Date().toISOString(),
    payload: { start: new Date(day + 'T20:00:00').toISOString(), end: new Date(day + 'T21:00:00').toISOString(), cat: 'family', note: 'dinner' } });
  await page.evaluate(() => { _inboxRunning = false; return applyAgentInbox(); });
  net.inbox.push({ op_id: '77777777-7777-4777-8777-777777777777', op: 'log_time', source: 'assistant', created_at: new Date().toISOString(),
    payload: { start: new Date(day + 'T19:30:00').toISOString(), end: new Date(day + 'T21:00:00').toISOString(), cat: 'friends', note: 'dinner with Kai', replaces: '66666666-6666-4666-8666-666666666666' } });
  await page.evaluate(() => { _inboxRunning = false; return applyAgentInbox(); });
  check('a Hub change swaps the old entry for the changed one', await page.evaluate(() => {
    const live = timeLogLive();
    const n = live.find(x => x.id === '77777777-7777-4777-8777-777777777777');
    return !live.some(x => x.id === '66666666-6666-4666-8666-666666666666') && !!state.meta.tombstones['timeLog:66666666-6666-4666-8666-666666666666']
      && n && n.cat === 'friends' && new Date(n.start).getHours() === 19;
  }), JSON.stringify(net.patches));
  net.inbox.push({ op_id: '88888888-8888-4888-8888-888888888888', op: 'log_time', source: 'assistant', created_at: new Date().toISOString(),
    payload: { start: new Date(day + 'T22:00:00').toISOString(), end: new Date(day + 'T23:00:00').toISOString(), cat: 'rest', replaces: '66666666-6666-4666-8666-666666666666' } });
  await page.evaluate(() => { _inboxRunning = false; return applyAgentInbox(); });
  check('a change to time that is gone is turned away', net.patches.some(p => p.status === 'rejected' && p.note === 'the time it changes is gone')
    && await page.evaluate(() => !timeLogLive().some(x => x.id === '88888888-8888-4888-8888-888888888888')), JSON.stringify(net.patches));
  net.retry.push({ op_id: '55555555-5555-4555-8555-555555555555', op: 'log_time', source: 'assistant', status: 'rejected', note: 'unknown op', created_at: new Date().toISOString(),
    payload: { start: new Date('2026-11-27T18:00:00').toISOString(), end: new Date('2026-11-27T19:00:00').toISOString(), cat: 'school' } });
  await page.evaluate(() => { _inboxRunning = false; return applyAgentInbox(); });
  check('time an older copy turned away as unknown gets applied now', await page.evaluate(() => timeLogLive().some(x => x.id === '55555555-5555-4555-8555-555555555555')));
  check('the app is v125 or later', await page.evaluate(() => Number(APP_VERSION.slice(1)) >= 125));

  // which device and version wrote each save
  net.events.length = 0;
  await page.evaluate(() => { state.timeLog.push({ id: 'z1', start: '2026-11-27T15:00:00.000Z', end: '2026-11-27T15:30:00.000Z', cat: 'other', note: '', by: 'jase', createdAt: new Date().toISOString() }); saveState(); });
  await page.clock.runFor(4000);
  for (let i = 0; i < 30 && !net.events.some(e => e.kind === 'save'); i++) await new Promise(r => setTimeout(r, 100));
  const saves = net.events.filter(e => e.kind === 'save');
  check('each save is logged with the app version and the copy it wrote', saves.length >= 1 && /^v1\d\d\|\d{4}-\d\d-\d\dT/.test(saves[saves.length - 1].ref) && ['phone', 'computer'].includes(saves[0].device), JSON.stringify(net.events));

  // no guesses table yet: no errors, just no guesses
  const net2 = Object.assign({}, net, { guessStatus: 404, guessGets: 0, events: [], inbox: [], patches: [], retry: [] });
  const page2 = await open(browser, net2, errors);
  await page2.evaluate(() => fetchTimeGuesses(true));
  await page2.clock.runFor(500);
  check('without the guesses table the sheet still works (guesses off)', await page2.evaluate(() => _guessOff === true));
  const gets1 = net2.guessGets;
  await page2.evaluate(() => fetchTimeGuesses(true));
  await page2.clock.runFor(500);
  check('once off, it stops asking for guesses this session', net2.guessGets === gets1 && gets1 >= 1, `${gets1} then ${net2.guessGets}`);

  // before the v123 SQL: the server turns save stamps away; they stop, and block check stamps still go out
  const net4 = { events: [], guesses: [], guessGets: 0, guessStatus: 0, inbox: [], patches: [], retry: [], refuseSave: true };
  const page4 = await open(browser, net4, errors);
  for (const n of [1, 2, 3]) {
    await page4.evaluate(n => { state.items.push({ id: 'sv' + n, title: 'save ' + n, date: todayDate(), trackCompletion: true }); saveState(); }, n);
    for (let i = 0; i < 20 && (net4.refused || 0) < 1; i++) await new Promise(r => setTimeout(r, 100));
    await page4.clock.runFor(3000);
    await new Promise(r => setTimeout(r, 300));
  }
  await page4.evaluate(() => logQueued('block_check', { ref: 'b-test', for_date: todayDate() }));
  for (let i = 0; i < 20 && !net4.events.some(e => e.kind === 'block_check'); i++) await new Promise(r => setTimeout(r, 100));
  check('a refused save stamp is sent once and never holds up block check stamps', net4.refused === 1 && net4.events.some(e => e.kind === 'block_check' && e.ref === 'b-test'),
    `refused ${net4.refused}, events ${JSON.stringify(net4.events.map(e => e.kind))}`);

  // the morning log comes first
  const page3 = await open(browser, { events: [], guesses: [], guessGets: 0, guessStatus: 0, inbox: [], patches: [], retry: [] }, errors);
  await page3.evaluate(() => { state.daily_state = state.daily_state.filter(d => d.date !== '2026-11-29'); morningDismissedFor = null; saveStateLocalOnly(); maybeAskGaps(false); });
  check('the sheet waits for the morning sleep log', !(await page3.$eval('#gap-sheet', e => e.classList.contains('open'))));

  check('no page errors', errors.length === 0, errors.join(' | '));
  const passed = results.filter(Boolean).length;
  console.log(`${passed}/${results.length} passed`);
  await browser.close();
  process.exit(passed === results.length ? 0 : 1);
})();
