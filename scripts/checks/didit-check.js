// v130 (Dec 4). Jase: "if a to-do passes without being completed it should ask a question, did you do this and if you
// click no then it asks what you did instead. Because I did not do studying in the timeframe but I cannt change it to
// what i did easily." And: "the what are you doing that pops up ... be able to see like what my task and to-dos are".
// Run: node scripts/checks/didit-check.js http://127.0.0.1:8790/index.html
const { chromium } = require('playwright');
const APP = process.argv[2] || 'http://127.0.0.1:8790/index.html';
let pass = 0, fail = 0;
const check = (name, ok, extra) => { if (ok) { pass++; console.log('PASS ' + name); } else { fail++; console.log('FAIL ' + name + (extra ? ' :: ' + extra : '')); } };
const NOW = '2026-12-04T17:30:00';
const PLAN = ' (Plan: Calc test 3. Movable.)';

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addInitScript(() => localStorage.setItem('agendaai_timelog_since_v1', String(new Date('2026-12-03T06:00:00').getTime())));
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.clock.install({ time: new Date(NOW) });
  await page.goto(APP);
  await page.waitForFunction(() => typeof state === 'object' && typeof openGapSheet === 'function');
  await page.clock.pauseAt(new Date('2026-12-04T17:30:30'));
  await page.evaluate(() => { document.querySelectorAll('.modal.open').forEach(m => m.classList.remove('open')); morningDismissedFor = todayDate(); });
  check('the app is v130 or later', await page.evaluate(() => Number(APP_VERSION.slice(1)) >= 130));

  const T = '2026-12-04', Y = '2026-12-03';
  await page.evaluate(({ T, Y, PLAN }) => {
    const base = { priority: 'normal', notes: '', createdAt: new Date().toISOString() };
    const add = (o) => state.items.push(Object.assign({}, base, o));
    add({ id: 'study', title: 'Calc test 3 practice problems', date: T, trackCompletion: true, suggestTime: '15:00', suggestMin: 60, notes: PLAN });
    add({ id: 'call', title: 'Call Vincent about the pilot', date: T, trackCompletion: true, time: '13:00' });
    add({ id: 'block', title: 'CSCI 1302 lab study', date: T, trackCompletion: false, time: '10:00', duration: 1, notes: PLAN });
    add({ id: 'class', title: 'Calc class', date: T, trackCompletion: false, time: '08:00', duration: 1.25 });
    add({ id: 'later', title: 'Read chapter 9', date: T, trackCompletion: true, suggestTime: '19:00', suggestMin: 45, notes: PLAN });
    add({ id: 'done', title: 'Email the professor', date: T, trackCompletion: true, time: '11:00' });
    add({ id: 'laundry', title: 'Laundry', date: T, trackCompletion: true });
    add({ id: 'skipped', title: 'Gym', date: T, trackCompletion: true, time: '07:00' });
    add({ id: 'old', title: 'Old timed to-do', date: '2026-12-01', trackCompletion: true, time: '09:00' });
    add({ id: 'yest', title: 'History reading', date: Y, trackCompletion: true, suggestTime: '20:00', suggestMin: 30, notes: PLAN });
    writeCompletion('done', 'item', '11:00', { at: new Date(2026, 11, 4, 11, 5).toISOString() });
    writeMissed('skipped', 'item');
    saveState();
  }, { T, Y, PLAN });

  const queue = () => page.evaluate(() => didItQueue().map(x => x.it.id));
  const panel = () => page.evaluate(() => {
    const p = document.getElementById('gap-panel'), open = document.getElementById('gap-sheet').classList.contains('open');
    return { open, mode: gapState && gapState.mode, h2: (p.querySelector('h2') || {}).textContent || '', text: p.textContent.replace(/\s+/g, ' ').trim(),
      todos: [...p.querySelectorAll('.gap-todo')].map(b => ({ id: b.dataset.id, on: b.classList.contains('on') })) };
  });
  const entries = () => page.evaluate(() => timeLogLive().map(r => ({ start: new Date(r.start).toTimeString().slice(0, 5), end: new Date(r.end).toTimeString().slice(0, 5),
    cat: r.cat, note: r.note, todo: r.todo || null, insteadOf: r.insteadOf || null, ...(r.catFrom ? { catFrom: r.catFrom } : {}) })));

  // 1. Which to-dos get asked
  let q = await queue();
  check('to-dos with a time that is over and not done are asked about, oldest first: yesterday\'s study, the old study block, the call, the study session',
    JSON.stringify(q) === JSON.stringify(['yest', 'block', 'call', 'study']), JSON.stringify(q));
  check('never asked: one still ahead, one done, one skipped, one with no time, an event (a must), and one older than yesterday',
    !['later', 'done', 'skipped', 'laundry', 'class', 'old'].some(id => q.includes(id)));

  // 2. It asks before the gaps
  await page.evaluate(() => maybeAskGaps(true));
  let s = await panel();
  check('opening the app asks "Did you do this?" before any gap, naming the to-do, its time and how many there are',
    s.open && s.mode === 'didit' && s.h2 === 'Did you do this?' && /History reading/.test(s.text) && /Yesterday, 8pm to 8:30pm/.test(s.text) && /TO-DO 1 OF 4/.test(s.text), s.text);

  // 3. Yes: done at its time, and its time logged as the to-do
  await page.evaluate(() => { const r = { id: 'pre', start: new Date(2026, 11, 3, 20, 10).toISOString(), end: new Date(2026, 11, 3, 20, 20).toISOString(),
    cat: 'phone', note: 'texting', by: 'jase', createdAt: new Date().toISOString() }; state.timeLog.push(r); saveState(); });
  await page.click('[data-gap-act="did-yes"]');
  let c = await page.evaluate(() => state.completions.filter(x => x.ref_id === 'yest').map(x => ({ date: x.date, time: x.time_done, off: x.minutes_from_planned })));
  check('Yes checks it off on its day, at its time', c.length === 1 && c[0].date === '2026-12-03' && c[0].time === '20:00' && c[0].off === 0, JSON.stringify(c));
  let e = (await entries()).filter(x => x.todo === 'yest');
  check('Yes logs its time as the to-do (School, its title), only around what he already logged then',
    e.length === 2 && e.every(x => x.cat === 'school' && x.note === 'History reading') && e[0].start === '20:00' && e[0].end === '20:10'
    && e[1].start === '20:20' && e[1].end === '20:30', JSON.stringify(e));
  s = await panel();
  check('then the next one is asked', s.open && s.mode === 'didit' && /CSCI 1302 lab study/.test(s.text) && /TO-DO 1 OF 3/.test(s.text), s.text);

  // 4. Yes on an older study block (it already fills its time): checked off, nothing doubled
  const before = (await entries()).length;
  await page.click('[data-gap-act="did-yes"]');
  check('Yes on a study block marks it done and logs nothing over it (the block already fills its time)',
    await page.evaluate(() => eventDone('block')) && (await entries()).length === before);

  // 5. Did it at another time
  s = await panel();
  check('the call is next', /Call Vincent/.test(s.text), s.text);
  await page.click('[data-gap-act="did-other"]');
  c = await page.evaluate(() => state.completions.filter(x => x.ref_id === 'call').map(x => x.date));
  check('"Did it, at another time" checks it off and leaves its time open for "What were you doing?"',
    c.length === 1 && (await entries()).length === before
    && await page.evaluate(() => upGaps('2026-12-04').some(g => g.start <= new Date(2026, 11, 4, 13, 0).getTime() && g.end >= new Date(2026, 11, 4, 13, 15).getTime())));

  // 6. No: what did you do instead
  s = await panel();
  check('the study session is last', /Calc test 3 practice problems/.test(s.text) && /Study session/.test(s.text), s.text);
  await page.click('[data-gap-act="did-no"]');
  s = await panel();
  check('No asks "What did you do instead?" for its time, naming the to-do',
    s.mode === 'instead' && s.h2 === 'What did you do instead?' && /NOT DONE/.test(s.text) && /Calc test 3 practice problems/.test(s.text)
    && /3pm to 4pm/.test(s.text), s.text);
  check('his words come first: the text box has the cursor', await page.evaluate(() => document.activeElement && document.activeElement.id === 'gap-note'));
  check('No is kept right away (so closing the sheet never loses it), as not done, never a Skip',
    await page.evaluate(() => notDoneLive().some(r => r.ref_id === 'study' && r.date === '2026-12-04') && !findMissed('study', '2026-12-04')));
  check('the to-do he said no to isn\'t offered as what he did', !s.todos.some(t => t.id === 'study'), JSON.stringify(s.todos));
  await page.type('#gap-note', 'went to the gym with Kai', { delay: 0 });
  await page.click('.gap-save');
  e = (await entries()).filter(x => x.insteadOf === 'study');
  check('his words are logged over its time, linked to the to-do he didn\'t do',
    e.length === 1 && e[0].start === '15:00' && e[0].end === '16:00' && e[0].cat === 'other' && e[0].catFrom === 'words' && e[0].note === 'went to the gym with Kai', JSON.stringify(e));   // v140: the sorter picks its category
  check('it stays on his list, open (not done, not skipped)', await page.evaluate(() =>
    !state.completions.some(c => c.ref_id === 'study') && groupUpcoming().today.some(i => i.id === 'study')));
  check('every to-do answered, nothing left to ask', (await queue()).length === 0, JSON.stringify(await queue()));
  check('after the to-dos, the gaps are asked as before', (await panel()).mode === 'gap');
  await page.evaluate(() => closeGapSheet(false));

  // 7. What the calendar and Today show
  await page.evaluate(() => { upDate = null; upView = 'day'; switchTab('upcoming'); renderUpcoming(); });
  const blk = await page.evaluate(() => { const b = document.querySelector('.up-blk[data-id="study"]'); return b && { cls: b.className, text: b.textContent }; });
  check('on the calendar the study session reads "Didn\'t happen", crossed out', blk && /up-didnt/.test(blk.cls) && /Didn't happen/.test(blk.text), JSON.stringify(blk));
  await page.evaluate(() => { switchTab('today'); render(); });
  const row = await page.evaluate(() => { const r = document.querySelector('.ag-row[data-id="study"]'); return r && r.textContent; });
  check('Today says "Not done at its time"', /Not done at its time/.test(row || ''), row);

  // 8. Done later still wins
  await page.evaluate(() => { writeCompletion('study', 'item', '15:00'); saveState(); });
  check('checking it off later wins over the No', await page.evaluate(() => !itemSaidNo(state.items.find(i => i.id === 'study')) || itemDoneAny(state.items.find(i => i.id === 'study')))
    && await page.evaluate(() => { const s = upSegments('2026-12-04').find(x => x.id === 'study'); return s && s.sub === 'Done' && !s.didnt; }));

  // 9. "I didn't do this" for anything with a time, an event too
  await page.evaluate(() => openActionSheet('item', 'class'));
  check('a past event he didn\'t mark done has "I didn\'t do this" in its sheet', await page.evaluate(() => !document.getElementById('action-didnt').hidden));
  await page.click('#action-didnt');
  s = await panel();
  check('it asks what he did instead, for the event\'s time', s.mode === 'instead' && /Calc class/.test(s.text) && /8am to 9:15am/.test(s.text), s.text);
  await page.type('#gap-note', 'slept in', { delay: 0 });
  await page.click('.gap-save');
  const seg = await page.evaluate(() => { const s = upSegments('2026-12-04').find(x => x.id === 'class'); return s && { covers: s.covers, sub: s.sub }; });
  check('an event he didn\'t do no longer counts as accounted-for time, and reads "Didn\'t happen"', seg && seg.covers === false && seg.sub === "Didn't happen", JSON.stringify(seg));
  check('the time he logged instead counts in the day\'s hours, not the event', await page.evaluate(() => {
    const sf = upSoFar('2026-12-04'); return !sf.totals.some(t => t.label === 'Events') || sf.totals.find(t => t.label === 'Events').ms < 75 * 60000; }));
  await page.evaluate(() => { closeGapSheet(false); openActionSheet('item', 'class'); });
  check('once he said so, the button is gone', await page.evaluate(() => document.getElementById('action-didnt').hidden));
  await page.evaluate(() => { closeActionSheet(); openActionSheet('item', 'later'); });
  check('not for something still ahead', await page.evaluate(() => document.getElementById('action-didnt').hidden));
  await page.evaluate(() => { closeActionSheet(); openActionSheet('item', 'done'); });
  check('not for something done', await page.evaluate(() => document.getElementById('action-didnt').hidden));
  await page.evaluate(() => { closeActionSheet(); openActionSheet('item', 'laundry'); });
  check('not for a to-do with no time', await page.evaluate(() => document.getElementById('action-didnt').hidden));
  await page.evaluate(() => closeActionSheet());

  // 10. No when the time is already filled in
  await page.evaluate(() => {
    state.items.push({ id: 'covered', title: 'Flashcards', date: '2026-12-04', trackCompletion: true, suggestTime: '12:00', suggestMin: 30, notes: ' (Plan: Calc test 3. Movable.)', priority: 'normal', createdAt: new Date().toISOString() });
    state.timeLog.push({ id: 'lunch', start: new Date(2026, 11, 4, 12, 0).toISOString(), end: new Date(2026, 11, 4, 12, 30).toISOString(), cat: 'meals', note: 'lunch with Mom', by: 'jase', createdAt: new Date().toISOString() });
    saveState(); maybeAskGaps(true);
  });
  const n0 = (await entries()).length;
  await page.click('[data-gap-act="did-no"]');
  check('No when he already logged that time: marked not done, nothing more to fill in, and he\'s told',
    await page.evaluate(() => notDoneLive().some(r => r.ref_id === 'covered')) && (await entries()).length === n0
    && await page.evaluate(() => /already filled in/.test(document.body.textContent)));

  // 11. Time he logged as a to-do (a tap in "What were you doing?") answers it too
  await page.evaluate(() => {
    state.items.push({ id: 'tagged', title: 'Pilot follow-up texts', date: '2026-12-04', trackCompletion: true, time: '16:30', priority: 'normal', createdAt: new Date().toISOString() });
    state.timeLog.push({ id: 'tg', start: new Date(2026, 11, 4, 16, 30).toISOString(), end: new Date(2026, 11, 4, 16, 50).toISOString(), cat: 'business', note: 'texts', todo: 'tagged', by: 'jase', createdAt: new Date().toISOString() });
    saveState();
  });
  check('a to-do whose time he already logged as it is not asked again', !(await queue()).includes('tagged'));

  // 11b. Time logged instead of a to-do only answers it around its time (a moved to-do is asked about at its new time)
  await page.evaluate(() => {
    state.items.push({ id: 'moved', title: 'Moved study', date: '2026-12-04', trackCompletion: true, suggestTime: '14:00', suggestMin: 30, notes: ' (Plan: Calc test 3. Movable.)', priority: 'normal', createdAt: new Date().toISOString() });
    state.timeLog.push({ id: 'oldno', start: new Date(2026, 11, 4, 9, 0).toISOString(), end: new Date(2026, 11, 4, 9, 30).toISOString(), cat: 'rest', note: 'nap', insteadOf: 'moved', by: 'jase', createdAt: new Date().toISOString() });
    saveState();
  });
  check('a No logged at another time (before it was moved) doesn\'t answer it at its new time', (await queue()).includes('moved'));
  await page.evaluate(() => { state.items = state.items.filter(i => i.id !== 'moved'); saveState(); });

  // 12. The Hub: logging time instead of a to-do answers it
  const apply = (row) => page.evaluate(row => applyInboxRow(Object.assign({ created_at: new Date().toISOString(), source: 'assistant' }, row)), row);
  await page.evaluate(() => { state.items.push({ id: 'hubtodo', title: 'Essay outline', date: '2026-12-04', trackCompletion: true, time: '16:00', duration: 0.25, priority: 'normal', createdAt: new Date().toISOString() }); saveState(); });
  check('(the essay outline is waiting to be asked)', (await queue()).includes('hubtodo'));
  let res = await apply({ op: 'log_time', op_id: 'h1', payload: { start: new Date(2026, 11, 4, 16, 0).toISOString(), end: new Date(2026, 11, 4, 16, 10).toISOString(), cat: 'friends', note: 'Kai came over', instead_of: 'hubtodo' } });
  check('time the Hub logs instead of a to-do keeps the link, and the app doesn\'t ask about it again',
    res.status === 'applied' && await page.evaluate(() => timeLogLive().some(r => r.id === 'h1' && r.insteadOf === 'hubtodo')) && !(await queue()).includes('hubtodo'), JSON.stringify(res));
  res = await apply({ op: 'delete_time', op_id: 'h1u', payload: { entry_id: 'h1' } });
  check('Undo in the Hub takes the answer back with the time', res.status === 'applied' && (await queue()).includes('hubtodo'));
  res = await apply({ op: 'log_time', op_id: 'h2', payload: { start: new Date(2026, 11, 4, 16, 0).toISOString(), end: new Date(2026, 11, 4, 16, 10).toISOString(), cat: 'friends', instead_of: 'nope' } });
  check('a link to a to-do that isn\'t there is refused', res.status === 'rejected', JSON.stringify(res));
  res = await apply({ op: 'log_time', op_id: 'h3', payload: { start: new Date(2026, 11, 4, 16, 0).toISOString(), end: new Date(2026, 11, 4, 16, 10).toISOString(), cat: 'school', note: 'outline', todo: 'hubtodo' } });
  check('the Hub can say the time was the to-do (todo)', res.status === 'applied' && await page.evaluate(() => timeLogLive().some(r => r.id === 'h3' && r.todo === 'hubtodo')));

  // 13. His to-dos in "What were you doing?"
  await page.evaluate(() => {
    for (const n of [1, 2, 3, 4, 5]) state.items.push({ id: 'extra' + n, title: 'Zz extra to-do ' + n, date: '2026-12-04', trackCompletion: true, priority: 'normal', createdAt: new Date().toISOString() });
    state.items.push({ id: 'evening', title: 'Review notes for CSCI', date: '2026-12-04', trackCompletion: true, suggestTime: '17:00', suggestMin: 20, notes: ' (Plan: Calc test 3. Movable.)', priority: 'normal', createdAt: new Date().toISOString() });
    saveState();
    closeGapSheet(false);
    openGapSheet({ mode: 'gap', gap: { date: '2026-12-04', start: new Date(2026, 11, 4, 17, 0).getTime(), end: new Date(2026, 11, 4, 17, 25).getTime() }, n: 1 });
  });
  s = await panel();
  const ids = s.todos.map(t => t.id);
  check('the sheet shows his to-dos for that time, the one planned then first, then the day\'s open ones',
    ids[0] === 'evening' && ids.includes('laundry'), JSON.stringify(ids));
  check('it leaves out what he said he didn\'t do, what he skipped, and what was done at another time',
    !ids.includes('covered') && !ids.includes('skipped') && !ids.includes('call') && !ids.includes('done'), JSON.stringify(ids));
  check('at most six', ids.length === 6, JSON.stringify(ids));
  await page.click('.gap-todo[data-id="laundry"]');
  s = await panel();
  let note = await page.evaluate(() => document.getElementById('gap-note').value);
  check('a tap fills in his words with the to-do and picks no category (v140: the sorter does)', note === 'Laundry' && s.todos.find(t => t.id === 'laundry').on
    && await page.evaluate(() => gapState.cat === null), note);
  await page.click('.gap-todo[data-id="evening"]');
  note = await page.evaluate(() => document.getElementById('gap-note').value);
  check('tapping another swaps it (his words were only the last one)', note === 'Review notes for CSCI', note);
  await page.fill('#gap-note', 'reviewed notes, then texted Kai');
  await page.click('.gap-todo[data-id="laundry"]');
  note = await page.evaluate(() => document.getElementById('gap-note').value);
  check('when he wrote his own words, a tap adds to them instead of replacing them', note === 'reviewed notes, then texted Kai, Laundry', note);
  await page.click('.gap-todo[data-id="laundry"]');
  check('tapping it again unlinks it', await page.evaluate(() => gapState.todo === null));
  await page.click('.gap-todo[data-id="evening"]');
  await page.click('.gap-save');
  const saved = await page.evaluate(() => timeLogLive().find(r => Date.parse(r.start) === new Date(2026, 11, 4, 17, 0).getTime()));
  check('the stretch is saved with a link to the to-do', saved && saved.todo === 'evening', JSON.stringify(saved));
  check('...so that to-do isn\'t asked about again', !(await queue()).includes('evening'));
  await page.evaluate(id => { closeGapSheet(false); openGapSheet({ mode: 'edit', entryId: id }); }, saved.id);
  s = await panel();
  check('editing that stretch shows the link, and it can be changed', (s.todos.find(t => t.id === 'evening') || {}).on === true, JSON.stringify(s.todos));
  await page.click('.gap-todo[data-id="evening"]');
  await page.click('.gap-save');
  check('unlinking in an edit removes the link', await page.evaluate(id => !timeLogLive().find(r => r.id === id).todo, saved.id));

  // 14. It syncs
  check('No answers sync between devices (merged by id, a delete stays deleted)', await page.evaluate(() => MERGE_COLLECTIONS.some(c => c.key === 'notDone')));
  const merged = await page.evaluate(() => {
    const a = JSON.parse(JSON.stringify(state)), b = JSON.parse(JSON.stringify(state));
    b.notDone.push({ id: 'other-device', ref_id: 'laundry', date: '2026-12-04', createdAt: new Date().toISOString() });
    b.meta.updated_at = new Date(Date.now() + 1000).toISOString();
    const m = mergeStates(a, b);
    return m.notDone.some(r => r.id === 'other-device') && m.notDone.some(r => r.ref_id === 'study');
  }).catch(e => 'ERR ' + e.message);
  check('a No from his phone and one from his laptop both survive a merge', merged === true, String(merged));

  // 15. Nothing broke
  await page.evaluate(() => { closeGapSheet(false); switchTab('upcoming'); upView = 'week'; renderUpcoming(); upView = 'day'; renderUpcoming(); switchTab('today'); render(); });
  check('no page errors', errors.length === 0, errors.join(' | '));

  console.log(`\n${pass} passed, ${fail} failed`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
