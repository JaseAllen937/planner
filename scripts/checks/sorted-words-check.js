// v140 (Dec 16). Jase: "also remove the auto topic picker completely now that AI puts it into a category", and "I
// already answered all of these and they continue poppping up. Consider making a way to store each answered question
// for all bots to look at before asking a dup question like a question bank almost."
// The words sheet picks nothing from his words; a stretch saved from words alone waits ("Sorting") for the sorter on
// his PC, which sends its category with set_entry_project; a category he picked is never changed. The Hub page saves
// his answer on the item as he sends it.
// Run: node scripts/checks/sorted-words-check.js http://127.0.0.1:8790/index.html
const { chromium } = require('playwright');
const APP = process.argv[2] || 'http://127.0.0.1:8790/index.html';
const HUB = APP.replace(/index\.html$/, 'hub.html');
let pass = 0, fail = 0;
const check = (name, ok, extra) => { if (ok) { pass++; console.log('PASS ' + name); } else { fail++; console.log('FAIL ' + name + (extra ? ' :: ' + extra : '')); } };
const NOW = '2026-12-16T18:30:00';

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addInitScript(() => localStorage.setItem('agendaai_timelog_since_v1', String(new Date('2026-12-16T06:00:00').getTime())));
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.clock.install({ time: new Date(NOW) });
  await page.goto(APP);
  await page.waitForFunction(() => typeof state === 'object' && typeof openGapSheet === 'function');
  await page.clock.pauseAt(new Date('2026-12-16T18:30:30'));
  await page.evaluate(() => document.querySelectorAll('.modal.open').forEach(m => m.classList.remove('open')));
  check('the app is v140 or later', await page.evaluate(() => Number(APP_VERSION.slice(1)) >= 140));
  const sw = await page.evaluate(async () => (await fetch('sw.js')).text());
  check('the offline copy matches the app, so phones pick it up', sw.includes(`const VERSION = '${await page.evaluate(() => APP_VERSION)}'`));

  const gap = (h1, m1, h2, m2) => ({ date: '2026-12-16', start: new Date(2026, 11, 16, h1, m1).getTime(), end: new Date(2026, 11, 16, h2, m2).getTime() });
  const openGap = (g) => page.evaluate(g => { closeGapSheet(false); openGapSheet({ mode: 'gap', gap: g, n: 1 }); }, g);
  const type = async (text) => { await page.fill('#gap-note', ''); await page.type('#gap-note', text, { delay: 0 }); };
  const last = () => page.evaluate(() => { const r = state.timeLog[state.timeLog.length - 1]; return r && JSON.parse(JSON.stringify(r)); });
  const apply = (row) => page.evaluate(row => applyInboxRow(Object.assign({ created_at: new Date().toISOString(), source: 'projects' }, row)), row);
  const seg = (id) => page.evaluate(id => { const s = upSegments('2026-12-16').find(x => x.kind === 'entry' && x.id === id); return s && s.label; }, id);

  // 1. Nothing is picked from his words
  await openGap(gap(15, 33, 17, 26));
  await type('mainly talking to family, played one game of chess');
  let sh = await page.evaluate(() => ({ cat: gapState.cat, on: document.querySelectorAll('#gap-panel .gap-cat.on').length,
    auto: document.querySelectorAll('#gap-panel .gap-cat.auto').length, proj: !!document.querySelector('#gap-panel .gap-project'),
    head: document.querySelector('#gap-panel .gap-cats-head').textContent }));
  check('typing picks no category and names no project', sh.cat === null && sh.on === 0 && sh.auto === 0 && !sh.proj, JSON.stringify(sh));
  check('the sheet says his words get sorted for him', /get sorted for you/.test(sh.head), sh.head);
  await page.click('.gap-save');
  let r = await last();
  check('words alone save as Other, marked for the sorter, with no project', r.cat === 'other' && r.catFrom === 'words' && !r.project && r.by === 'jase', JSON.stringify(r));
  const wid = r.id;
  check('the calendar says it\'s being sorted', await seg(wid) === 'Sorting', await seg(wid));

  // 2. The sorter's category
  let res = await apply({ op_id: 's1', op: 'set_entry_project', payload: { entries: [{ entry_id: wid, project_id: null, cat: 'family' }],
    old: [{ entry_id: wid, project_id: null, cat: 'other', cat_from: 'words' }] } });
  r = await last();
  check('the sorter\'s category goes in and the stretch is no longer waiting', res.status === 'applied' && r.cat === 'family' && r.catFrom === 'sorter' && r.id === wid, JSON.stringify([res, r]));
  check('the calendar shows the category now', await seg(wid) === 'Family', await seg(wid));
  res = await apply({ op_id: 's2', op: 'set_entry_project', payload: { entries: [{ entry_id: wid, project_id: null, cat: 'other', cat_from: 'words' }] } });
  r = await last();
  check('an Undo puts it back as waiting for the sorter', res.status === 'applied' && r.cat === 'other' && r.catFrom === 'words', JSON.stringify(r));
  await apply({ op_id: 's3', op: 'set_entry_project', payload: { entries: [{ entry_id: wid, project_id: null, cat: 'family' }] } });

  // 3. His own pick is his
  await openGap(gap(17, 30, 18, 0));
  await type('chess');
  await page.click('.gap-cat[data-cat="rest"]');
  await page.click('.gap-save');
  r = await last();
  check('a category he taps is saved as his', r.cat === 'rest' && !r.catFrom, JSON.stringify(r));
  const mine = r.id;
  res = await apply({ op_id: 's4', op: 'set_entry_project', payload: { entries: [{ entry_id: mine, project_id: null, cat: 'school' }] } });
  r = await page.evaluate(id => state.timeLog.find(x => x.id === id), mine);
  check('the sorter never changes a category he picked', res.status !== 'rejected' && r.cat === 'rest' && !r.catFrom, JSON.stringify([res, r]));
  const odd = await apply({ op_id: 's5', op: 'set_entry_project', payload: { entries: [{ entry_id: wid, project_id: null, cat: 'nope' }] } });
  const unk = await apply({ op_id: 's6', op: 'set_entry_project', payload: { entries: [{ entry_id: wid, project_id: null, cat: 'unknown' }] } });
  const bad = await apply({ op_id: 's7', op: 'set_entry_project', payload: { entries: [{ entry_id: wid, project_id: null, cat: 5 }] } });
  r = await page.evaluate(id => state.timeLog.find(x => x.id === id), wid);
  check('a category he doesn\'t have, or Unknown, changes nothing; one that isn\'t text is turned away',
    odd.status !== 'rejected' && unk.status !== 'rejected' && bad.status === 'rejected' && r.cat === 'family', JSON.stringify([odd, unk, bad, r.cat]));
  await page.evaluate(() => state.timeProjects.push({ id: 'p-chess', label: 'Chess', cat: 'rest', words: ['chess'] }));
  res = await apply({ op_id: 's8', op: 'set_entry_project', payload: { entries: [{ entry_id: wid, project_id: 'p-chess', cat: 'friends' }] } });
  r = await page.evaluate(id => state.timeLog.find(x => x.id === id), wid);
  check('a project and the sorter\'s category can come in one change', res.status === 'applied' && r.project === 'p-chess' && r.cat === 'friends', JSON.stringify(r));

  // 4. Editing
  await page.evaluate(id => { closeGapSheet(false); openGapSheet({ mode: 'edit', entryId: id }); }, wid);
  await page.fill('#gap-note', 'talking to family, one game of chess with Shaydon');
  await page.evaluate(() => document.getElementById('gap-note').dispatchEvent(new Event('input', { bubbles: true })));
  await page.click('.gap-save');
  r = await page.evaluate(id => state.timeLog.find(x => x.id === id), wid);
  check('new words on one the sorter picked go back to the sorter, project and all', r.catFrom === 'words' && !r.project, JSON.stringify(r));
  await page.evaluate(id => { closeGapSheet(false); openGapSheet({ mode: 'edit', entryId: id }); }, wid);
  await page.click('.gap-cat[data-cat="friends"]');   // takes the sorter's pick off
  await page.click('.gap-cat[data-cat="family"]');
  await page.click('.gap-save');
  r = await page.evaluate(id => state.timeLog.find(x => x.id === id), wid);
  check('his tap in an edit makes it his', r.cat === 'family' && !r.catFrom, JSON.stringify(r));

  // Taking every category off in an edit hands it back to the sorter
  await page.evaluate(id => { closeGapSheet(false); openGapSheet({ mode: 'edit', entryId: id }); }, mine);
  await page.click('.gap-cat[data-cat="rest"]');
  await page.click('.gap-save');
  r = await page.evaluate(id => state.timeLog.find(x => x.id === id), mine);
  check('with every category taken off in an edit, it goes to the sorter', r.cat === 'other' && r.catFrom === 'words', JSON.stringify(r));
  // the sorter's category comes off his other categories on that stretch
  await page.evaluate(id => { state.timeLog.find(x => x.id === id).tags = ['family', 'phone']; }, mine);
  await apply({ op_id: 's9', op: 'set_entry_project', payload: { entries: [{ entry_id: mine, project_id: null, cat: 'family' }] } });
  r = await page.evaluate(id => state.timeLog.find(x => x.id === id), mine);
  check('the category it picks isn\'t also listed as one of the others', r.cat === 'family' && JSON.stringify(r.tags) === '["phone"]', JSON.stringify(r));

  // the sorter can find nothing better than Other: it's still done waiting
  await openGap(gap(18, 25, 18, 28));
  await type('stuff');
  await page.click('.gap-save');
  const other = (await last()).id;
  await apply({ op_id: 's10', op: 'set_entry_project', payload: { entries: [{ entry_id: other, project_id: null, cat: 'other' }] } });
  r = await page.evaluate(id => state.timeLog.find(x => x.id === id), other);
  check('when the sorter picks Other, it stops showing as Sorting', r.cat === 'other' && r.catFrom === 'sorter' && await seg(other) === 'Other', JSON.stringify(r));

  // 5. A to-do tap fills in his words but picks no category
  await page.evaluate(() => { state.items.push({ id: 'todo1', title: 'Laundry', date: '2026-12-16', time: '19:00', done: false }); saveState(); });
  await openGap(gap(18, 0, 18, 25));
  const todoCat = await page.evaluate(() => { upPickTodo('todo1'); return { cat: gapState.cat, note: gapState.note }; });
  check('a to-do tap fills in his words and picks no category', todoCat.cat === null && todoCat.note === 'Laundry', JSON.stringify(todoCat));
  await page.evaluate(() => closeGapSheet(false));
  check('no page errors in the app', errors.length === 0, errors.join(' | '));

  // 6. The Hub page saves his answer on the item as he sends it (the question bank)
  const hub = await ctx.newPage();
  const hubErrors = [], patches = [];
  let oldSql = false;
  hub.on('pageerror', e => hubErrors.push(String(e)));
  await hub.addInitScript(() => localStorage.setItem('agendaai_hub_session', JSON.stringify({ access_token: 'x.eyJleHAiOjk5OTk5OTk5OTl9.x', refresh_token: 'r', user_id: 'u1', email: 'j@x.com', expires_at: 9999999999 })));
  await hub.route('**/rest/v1/**', async route => {
    const req = route.request(), url = req.url(), m = req.method();
    if (url.includes('/waiting') && m === 'PATCH') {
      const body = JSON.parse(req.postData() || '{}');
      patches.push({ url, body });
      if (oldSql && 'answer' in body) return route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ code: 'PGRST204', message: "Could not find the 'answer' column" }) });
      return route.fulfill({ status: 204, body: '' });
    }
    if (url.includes('/waiting')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([
      { id: 7, created_at: '2026-12-16T23:00:00Z', kind: 'question', source: 'tracker', title: 'Phone 9:25 to 10:24pm, YouTube?', detail: '', actions: [{ label: 'Answer', do: 'answer' }, { label: 'Yes', do: 'send', text: 'Yes, that was YouTube' }], snooze_until: null },
      { id: 8, created_at: '2026-12-16T23:01:00Z', kind: 'question', source: 'people', title: 'Did you talk to anyone today?', detail: '', actions: [{ label: 'Answer', do: 'answer' }], snooze_until: null }]) });
    if (m === 'POST') return route.fulfill({ status: 201, contentType: 'application/json', body: '[]' });
    return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });
  await hub.goto(HUB);
  await hub.waitForFunction(() => typeof sendText === 'function');
  await hub.waitForTimeout(400);
  await hub.evaluate(() => sendText('YouTube, then some Snapchat', false, { id: 7, title: 'Phone 9:25 to 10:24pm, YouTube?' }));
  await hub.waitForTimeout(300);
  const p7 = patches.filter(p => p.url.includes('id=eq.7'));
  check('his answer is saved on the item as he sends it', p7.length === 1 && p7[0].body.status === 'answered' && p7[0].body.answer === 'YouTube, then some Snapchat' && p7[0].url.includes('status=eq.open'), JSON.stringify(p7));
  oldSql = true;
  await hub.evaluate(() => sendText('Shaydon, at the Chinese place', false, { id: 8, title: 'Did you talk to anyone today?' }));
  await hub.waitForTimeout(300);
  const p8 = patches.filter(p => p.url.includes('id=eq.8'));
  check('before the bank SQL is run, the item still closes (without the words)', p8.length === 2 && 'answer' in p8[0].body && !('answer' in p8[1].body) && p8[1].body.status === 'answered', JSON.stringify(p8));
  oldSql = false;
  const long = 'x'.repeat(600);
  await hub.evaluate(t => sendText(t, false, { id: 9, title: 'Long one?' }), long);
  await hub.waitForTimeout(300);
  const p9 = patches.filter(p => p.url.includes('id=eq.9'));
  check('a long answer is kept to the bank\'s 500 characters', p9.length === 1 && p9[0].body.answer.length === 500, JSON.stringify(p9.map(p => p.body.answer && p.body.answer.length)));
  check('no page errors in the Hub', hubErrors.length === 0, hubErrors.join(' | '));

  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
