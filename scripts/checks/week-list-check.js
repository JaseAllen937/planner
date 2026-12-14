// v134 (Dec 10). Jase: "to-dos is simply events and etc like appointments games and other stuff like that where as the
// list is individual things such as "List 5 bats" or "complete bsi weekly goals" ... "10 hours of study time"
// anything I decide." Made in the Sunday review, done by the next one. "if I do not check off something and check off
// work then it does not apply." Hours count "automatically based on what I log or say in hub". The goal bot puts items
// on his days ("Put blocks on the calendar").
// Run: node scripts/checks/week-list-check.js http://127.0.0.1:8790/index.html
const { chromium } = require('playwright');
const APP = process.argv[2] || 'http://127.0.0.1:8790/index.html';
let pass = 0, fail = 0;
const check = (name, ok, extra) => { if (ok) { pass++; console.log('PASS ' + name); } else { fail++; console.log('FAIL ' + name + (extra ? ' :: ' + extra : '')); } };
const THU = '2026-12-10T18:00:00';

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.clock.install({ time: new Date(THU) });
  await page.goto(APP);
  await page.waitForFunction(() => typeof state === 'object' && typeof applyInboxRow === 'function' && typeof openWeekView === 'function');
  await page.clock.pauseAt(new Date('2026-12-10T18:00:30'));
  await page.evaluate(() => { document.querySelectorAll('.modal.open').forEach(m => m.classList.remove('open')); morningDismissedFor = todayDate(); });
  check('the app is v134 or later', await page.evaluate(() => Number(APP_VERSION.slice(1)) >= 134));
  const apply = (row) => page.evaluate(row => applyInboxRow(Object.assign({ created_at: new Date().toISOString(), source: 'goal-bot' }, row)), row);

  // A BSI goal that follows the doc, a Work habit, a School focus type
  await page.evaluate(() => {
    goalsList().push({ id: 'g-bsi', name: 'BSI', why: '', habitIds: [], createdAt: '2026-12-09T00:00:00Z', doc: { title: 'BSI doc', url: 'https://docs.google.com/document/d/x/edit' },
      outline: [{ tab: 'This week: December 9 to 16', section: '', ids: ['m1', 'm2'] }, { tab: 'Workstreams', section: '1. Site', ids: ['m3'] }] });
    goalMilestonesList().push({ id: 'm1', goalId: 'g-bsi', text: 'Finish the site', doneDate: '2026-12-09', createdAt: '2026-12-09T00:00:00Z' },
      { id: 'm2', goalId: 'g-bsi', text: 'Launch', doneDate: null, createdAt: '2026-12-09T00:00:00Z' },
      { id: 'm3', goalId: 'g-bsi', text: 'Add counts', doneDate: null, createdAt: '2026-12-09T00:00:00Z' });
    state.spaces = state.spaces || [];
    state.spaces.push({ id: 'sp-life', name: 'Life', order: 99, createdAt: '2026-11-01T00:00:00Z' });
    blocksData().push({ id: 'b-work', spaceId: 'sp-life', order: 0, createdAt: '2026-11-01T00:00:00Z', label: 'Work', type: 'checkbox', recurrence: { kind: 'daily' }, checks: {} });
    if (!state.focusTypes.some(t => t.id === 'ft_school')) state.focusTypes.push({ id: 'ft_school', label: 'School', color: 'blue', order: 9, archived: false });
    saveState();
  });

  // 1. His words make the item
  const parsed = await page.evaluate(() => [weekParse('10 hours of study time'), weekParse('Complete BSI weekly goals'), weekParse('List 5 bats'),
    weekParse('6 hrs of exercise'), weekParse('3 hours business calls'), weekParse('Read for 4 hours')]);
  check('"10 hours of study time" is 10 hours of School', parsed[0].target === 10 && parsed[0].unit === 'h' && parsed[0].cat === 'school', JSON.stringify(parsed[0]));
  check('"Complete BSI weekly goals" follows the BSI goal\'s This week', parsed[1].goalId === 'g-bsi' && parsed[1].goalTab === 'this week' && !parsed[1].unit);
  check('"List 5 bats" is a plain check (5 is part of the words, not hours)', !parsed[2].unit && !parsed[2].goalId);
  check('"6 hrs of exercise" and "3 hours business calls" find their categories', parsed[3].cat === 'exercise' && parsed[4].cat === 'business');
  check('hours with no category it can tell are still hours, waiting for a category', parsed[5].unit === 'h' && parsed[5].cat === null);

  // 2. Making the list on the page (no list yet: it starts this week's)
  await page.evaluate(() => openWeekView());
  for (const t of ['List 5 bats', '10 hours of study time', 'Complete BSI weekly goals', 'Call 3 HVAC shops']) {
    await page.fill('#week-add-input', t);
    await page.click('#week-add-btn');
  }
  const items = await page.evaluate(() => weekItemsFor(activeWeekKey()).map(i => ({ text: i.text, week: i.week })));
  check('items added on the page start this week\'s list, in order', items.map(i => i.text).join('|') === 'List 5 bats|10 hours of study time|Complete BSI weekly goals|Call 3 HVAC shops'
    && items.every(i => i.week === '2026-12-10'), JSON.stringify(items));
  check('the list is its own thing: no to-dos were made', await page.evaluate(() => !state.items.some(i => /bats|HVAC/.test(i.title || ''))));
  await page.click('[data-week-act="work"][data-id="' + await page.evaluate(() => weekItemsFor(activeWeekKey())[3].id) + '"]');
  check('the Work chip marks a work item', await page.evaluate(() => weekItemsFor(activeWeekKey())[3].work === true));
  // v135: work items are marked from their words; his tap wins and stays
  check('v135: "Complete BSI weekly goals" is marked work from its words, "List 5 bats" and "10 hours of study time" aren\'t',
    await page.evaluate(() => { const xs = weekItemsFor(activeWeekKey()); return xs[2].work === true && !xs[0].work && !xs[1].work; }));
  await page.click('[data-week-act="work"][data-id="' + await page.evaluate(() => weekItemsFor(activeWeekKey())[2].id) + '"]');
  await page.evaluate(() => { render(); renderWeek(); });
  check('v135: tapping Work off one keeps it off', await page.evaluate(() => weekItemsFor(activeWeekKey())[2].work === false));

  // 3. Hours from what he logs, and focus sessions, overlaps once
  await page.evaluate(() => {
    state.timeLog.push({ id: 'tl1', start: '2026-12-10T14:00:00.000Z', end: '2026-12-10T16:00:00.000Z', cat: 'school', note: '', by: 'jase' });
    state.focusSessions.push({ id: 'fs1', date: '2026-12-10', type: 'ft_school', start: '2026-12-10T15:30:00.000Z', end: '2026-12-10T16:30:00.000Z' });
    state.timeLog.push({ id: 'tl2', start: '2026-12-10T17:00:00.000Z', end: '2026-12-10T18:00:00.000Z', cat: 'business', note: '', by: 'jase' });
    saveState();
  });
  const hrs = await page.evaluate(() => { const it = weekItemsFor(activeWeekKey())[1]; return weekItemState(it); });
  check('2h of School logged plus a 1h School session that overlaps it by 30 minutes count 2.5 of 10 h', hrs.kind === 'hours' && hrs.have === 2.5 && hrs.label === '2.5 of 10 h School', JSON.stringify(hrs));
  const goalSt = await page.evaluate(() => weekItemState(weekItemsFor(activeWeekKey())[2]));
  check('the BSI week item counts that goal\'s This week tasks only', goalSt.kind === 'goal' && goalSt.have === 1 && goalSt.need === 2 && !goalSt.done, JSON.stringify(goalSt));
  await page.evaluate(() => { findMilestone('m2').doneDate = '2026-12-10'; saveState(); });
  check('and is done when they all are', await page.evaluate(() => weekItemState(weekItemsFor(activeWeekKey())[2]).done));

  // 4. The Today card
  await page.evaluate(() => { closeWeekView(); render(); });
  let card = await page.evaluate(() => document.getElementById('week-card-wrap').textContent.replace(/\s+/g, ' '));
  check('Today shows the week: what\'s open, with hours as numbers, and what\'s done', /This week/.test(card) && /List 5 bats/.test(card) && /2\.5 of 10 h School/.test(card) && /Done/.test(card), card);
  await page.click('#week-card-wrap [data-week-act="toggle"]');
  check('checking one off from Today marks it done today', await page.evaluate(() => weekItemsFor(activeWeekKey())[0].doneDate === '2026-12-10'));
  check('it stays on the card, struck through', await page.evaluate(() => [...document.querySelectorAll('#week-card-wrap .week-row.done .week-row-text')].some(t => t.textContent === 'List 5 bats'
    && getComputedStyle(t).textDecorationLine.includes('line-through'))));

  // 5. The Work habit: it counts only with a work item that day
  await page.evaluate(() => { openWeekView(); });
  check('v135: his habit named Work is found by itself, no picking', await page.evaluate(() => findBlock('b-work').needsWeekWork === true
    && findBlock('b-work').weekWorkAuto === true && document.getElementById('week-work-block').value === 'b-work'
    && /Found by its name: Work/.test(document.getElementById('week-body').textContent)));
  await page.selectOption('#week-work-block', 'b-work');
  check('the page sets which habit is Work', await page.evaluate(() => findBlock('b-work').needsWeekWork === true));
  check('v135: once he picks it himself, the page stops saying it was found by name', await page.evaluate(() => !findBlock('b-work').weekWorkAuto
    && !/Found by its name/.test(document.getElementById('week-body').textContent)));
  await page.evaluate(() => { closeWeekView(); toggleBlockToday('b-work'); });
  let w = await page.evaluate(() => ({ c: !!(findBlock('b-work').checks || {})['2026-12-10'], h: !!(findBlock('b-work').heldChecks || {})['2026-12-10'] }));
  check('Work checked with no work item done today is held, not counted', !w.c && w.h, JSON.stringify(w));
  check('the habit row says why', await page.evaluate(() => { spaceViewId = 'sp-life'; return typeof renderCheckboxRow === 'function'
    && /counts once a work item is checked off today/.test(renderCheckboxRow(findBlock('b-work'), 0, 1)); }));
  const call = await page.evaluate(() => weekItemsFor(activeWeekKey())[3].id);
  await page.evaluate(id => weekToggle(id), call);
  w = await page.evaluate(() => ({ c: !!(findBlock('b-work').checks || {})['2026-12-10'], h: !!(findBlock('b-work').heldChecks || {})['2026-12-10'] }));
  check('checking off a work item lets the held Work check count', w.c && !w.h, JSON.stringify(w));
  await page.evaluate(id => weekToggle(id), call);
  w = await page.evaluate(() => ({ c: !!(findBlock('b-work').checks || {})['2026-12-10'], h: !!(findBlock('b-work').heldChecks || {})['2026-12-10'] }));
  check('unchecking it holds Work again', !w.c && w.h, JSON.stringify(w));
  await page.evaluate(() => toggleBlockToday('b-work'));
  check('tapping a held Work clears it', await page.evaluate(() => !(findBlock('b-work').checks || {})['2026-12-10'] && !(findBlock('b-work').heldChecks || {})['2026-12-10']));
  let r = await apply({ op_id: 'cb1', op: 'check_block', payload: { block_id: 'b-work', date: '2026-12-10' } });
  check('a bot checking Work is held the same way', r.status === 'applied' && r.note === 'held until a work item is checked off'
    && await page.evaluate(() => !!findBlock('b-work').heldChecks['2026-12-10'] && !findBlock('b-work').checks['2026-12-10']), JSON.stringify(r));
  // hours toward a work item that day count as work done
  await page.evaluate(() => { const it = weekAdd('8 hours of BSI work', true); saveState(); render(); });
  check('time logged toward a work hours item that day lets Work count', await page.evaluate(() => !!findBlock('b-work').checks['2026-12-10'] && !findBlock('b-work').heldChecks['2026-12-10']));
  check('a habit that isn\'t Work is never held', await page.evaluate(() => {
    blocksData().push({ id: 'b-gym', spaceId: 'sp-life', order: 1, createdAt: '2026-11-01T00:00:00Z', label: 'Gym', type: 'checkbox', recurrence: { kind: 'daily' }, checks: {} });
    return setBlockCheck(findBlock('b-gym'), '2026-12-10') === 'checked'; }));
  check('a week with no work items, or before his first list, leaves Work as it was', await page.evaluate(() => {
    weekItemsList().push(Object.assign(weekNewItem('old-1', '2026-11-29', 'Clean the garage', false, 1)));
    return setBlockCheck(findBlock('b-work'), '2026-12-02') === 'checked' && setBlockCheck(findBlock('b-work'), '2026-11-20') === 'checked'
      && weekSettleWork('2026-12-02') === false && !!findBlock('b-work').checks['2026-12-02']; }));
  r = await apply({ op_id: 'ub1', op: 'uncheck_block', payload: { block_id: 'b-work', date: '2026-12-10' } });
  check('a bot unchecking Work clears it', r.status === 'applied' && await page.evaluate(() => !blockCheckedOrHeld(findBlock('b-work'), '2026-12-10')));

  // 6. The calendar: the goal bot's slots
  const bats = await page.evaluate(() => weekItemsFor(activeWeekKey())[1].id);
  r = await apply({ op_id: 'pl1', op: 'place_week_item', payload: { item_id: bats, slots: [{ date: '2026-12-11', time: '15:00', min: 120 }, { date: '2026-12-12', time: '10:00', min: 90 }] } });
  check('place_week_item puts an item on his days', r.status === 'applied' && r.changed);
  const seg = await page.evaluate(() => upSegments('2026-12-11').find(s => s.kind === 'week'));
  check('the calendar shows it as a planned block that never covers the time', seg && seg.label === '10 hours of study time' && seg.covers === false
    && seg.end - seg.start === 120 * 60000 && /of 10 h School/.test(seg.sub), JSON.stringify(seg));
  check('tapping it opens the week list', await page.evaluate(() => /data-up-act="week"/.test(upBlockHtml(Object.assign({ lane: 0, lanes: 1 }, upSegments('2026-12-11').find(s => s.kind === 'week')), 40, '2026-12-11'))));
  r = await apply({ op_id: 'pl2', op: 'place_week_item', payload: { item_id: bats, slots: [{ date: '2026-12-11', time: '15:00', min: 120 }, { date: '2026-12-12', time: '10:00', min: 90 }] } });
  check('the same slots again change nothing', r.status === 'applied' && r.note === 'already so');
  for (const [sl, why] of [[[{ date: '2026-12-11', time: '3pm', min: 60 }], 'a time that isn\'t HH:MM'], [[{ date: '2026-12-11', time: '15:00', min: 600 }], 'a block over 8 hours'],
    [[{ date: 'Dec 11', time: '15:00', min: 60 }], 'a date that isn\'t a date'], [Array.from({ length: 15 }, () => ({ date: '2026-12-11', time: '15:00', min: 30 })), 'more than 14 slots']]) {
    r = await apply({ op_id: 'bad-' + why, op: 'place_week_item', payload: { item_id: bats, slots: sl } });
    check('place_week_item refuses ' + why, r.status === 'rejected', JSON.stringify(r));
  }
  await page.evaluate(() => render());
  card = await page.evaluate(() => document.getElementById('week-card-wrap').textContent.replace(/\s+/g, ' '));

  // 7. The other ops
  r = await apply({ op_id: 'aw1', op: 'add_week_item', payload: { text: 'Text Balu the launch date', work: true } });
  check('add_week_item adds to the list in use', r.status === 'applied' && await page.evaluate(() => { const i = findWeekItem('aw1'); return i && i.week === activeWeekKey() && i.work === true; }));
  r = await apply({ op_id: 'aw1', op: 'add_week_item', payload: { text: 'Text Balu the launch date' } });
  check('the same add twice is one item', r.note === 'already present');
  r = await apply({ op_id: 'ck1', op: 'check_week_item', payload: { item_id: 'aw1', date: '2026-12-10' } });
  check('check_week_item checks it off, and Work follows', r.status === 'applied' && await page.evaluate(() => findWeekItem('aw1').doneDate === '2026-12-10'));
  r = await apply({ op_id: 'ck2', op: 'check_week_item', payload: { item_id: 'aw1', date: '2026-12-10' } });
  check('checking it again changes nothing', r.note === 'already checked');
  r = await apply({ op_id: 'ck3', op: 'check_week_item', payload: { item_id: bats, date: '2026-12-11' } });
  check('a check-off dated in the future is refused', r.status === 'rejected');
  r = await apply({ op_id: 'uk1', op: 'uncheck_week_item', payload: { item_id: 'aw1' } });
  check('uncheck_week_item (Undo) opens it again', r.status === 'applied' && await page.evaluate(() => findWeekItem('aw1').doneDate === null));
  r = await apply({ op_id: 'ew1', op: 'edit_week_item', payload: { item_id: 'aw1', set: { text: '4 hours of study for calc' } } });
  check('edit_week_item rereads the words', r.status === 'applied' && await page.evaluate(() => { const i = findWeekItem('aw1'); return i.target === 4 && i.cat === 'school'; }));
  r = await apply({ op_id: 'ew2', op: 'edit_week_item', payload: { item_id: 'aw1', set: { cat: 'nope' } } });
  check('edit_week_item refuses a category that isn\'t his', r.status === 'rejected');
  r = await apply({ op_id: 'ew3', op: 'edit_week_item', payload: { item_id: 'aw1', set: { doneDate: '2026-12-10' } } });
  check('edit_week_item refuses fields it doesn\'t take', r.status === 'rejected');
  r = await apply({ op_id: 'dw1', op: 'delete_week_item', payload: { item_id: 'aw1' } });
  check('delete_week_item takes it off and it never comes back', r.status === 'applied' && await page.evaluate(() => !findWeekItem('aw1') && !!state.meta.tombstones['weekItems:aw1']));
  r = await apply({ op_id: 'aw1', op: 'add_week_item', payload: { text: 'x' } });
  check('a deleted id isn\'t added again', r.note === 'deleted in app');
  check('a v133 copy\'s "unknown op" week rows are tried again, and an add goes in before a delete', await page.evaluate(() =>
    ['add_week_item', 'delete_week_item', 'edit_week_item', 'check_week_item', 'uncheck_week_item', 'place_week_item'].every(o => INBOX_V104_OPS.includes(o))
    && INBOX_RANK.add_week_item < 1 && INBOX_RANK.delete_week_item > 1));

  // 8. The Sunday review makes next week's list
  await page.clock.setSystemTime(new Date('2026-12-13T21:00:00'));
  await page.evaluate(() => { render(); openReviewView(); });
  let sec = await page.evaluate(() => document.getElementById('review-week').textContent.replace(/\s+/g, ' '));
  check('the review ends with next week\'s list, offering what\'s still open to carry over', /Next week's list/.test(sec) && /Still open from this week/.test(sec)
    && /10 hours of study time/.test(sec) && /Call 3 HVAC shops/.test(sec) && !/List 5 bats/.test(sec), sec);
  const callId = await page.evaluate(() => weekItemsFor('2026-12-10').find(i => i.text === 'Call 3 HVAC shops').id);
  await page.click(`#review-week [data-wr-act="carry"][data-id="${callId}"]`);
  check('he can drop one', /Drop/.test(await page.evaluate(() => document.getElementById('review-week').textContent)));
  await page.fill('#review-week-input', 'Run 3 times');
  await page.click('#review-week-add');
  await page.fill('#review-week-input', 'Text 2 brokers');
  await page.press('#review-week-input', 'Enter');
  await page.click('#review-week [data-wr-act="work"][data-i="1"]');
  await page.fill('#review-week-input', 'Send client invoices');
  await page.click('#review-week-add');
  check('v135: in the review, an item whose words are work comes marked Work', await page.evaluate(() => reviewDraft.week.add.map(d => d.work).join() === 'false,true,true'
    && document.querySelector('#review-week [data-wr-act="work"][data-i="2"]').classList.contains('on')));
  await page.click('#review-week [data-wr-act="del"][data-i="2"]');
  await page.fill('#review-week-input', 'Read 2 books, call mom');
  await page.click('#review-week-add');
  check('v138: in the review, a typed line becomes one draft item each', await page.evaluate(() => reviewDraft.week.add.slice(2).map(d => d.text).join('|') === 'Read 2 books|Call mom'));
  await page.click('#review-week [data-wr-act="del"][data-i="3"]');
  await page.click('#review-week [data-wr-act="del"][data-i="2"]');
  await page.fill('#review-q1', 'A fine week');
  await page.evaluate(() => { reviewDraft.q1 = 'A fine week'; });
  await page.click('#review-save-btn');
  const next = await page.evaluate(() => weekItemsFor('2026-12-13').map(i => ({ t: i.text, w: !!i.work, c: !!i.carriedFrom, done: i.doneDate, slots: (i.slots || []).length })));
  check('saving makes next week\'s list: what he carried, and what he added, with his Work marks', JSON.stringify(next.map(n => n.t)) === JSON.stringify(['10 hours of study time', '8 hours of BSI work', 'Run 3 times', 'Text 2 brokers'])
    && next[0].c && !next[2].w && next[3].w && next.every(n => !n.done && n.slots === 0), JSON.stringify(next));
  check('what he dropped stays on the old list only', await page.evaluate(() => weekItemsFor('2026-12-13').every(i => i.text !== 'Call 3 HVAC shops')));
  check('the new list is now the one in use, and hours start over from Monday', await page.evaluate(() => activeWeekKey() === '2026-12-13'
    && weekItemState(weekItemsFor('2026-12-13')[0]).have === 0 && weekWindowStart('2026-12-13') === upAt('2026-12-14', '00:00')));
  check('the review itself saved', await page.evaluate(() => (reviewForNight() || {}).q1 === 'A fine week'));
  await page.evaluate(() => openReviewView());
  sec = await page.evaluate(() => document.getElementById('review-week').textContent.replace(/\s+/g, ' '));
  check('opening the review again doesn\'t offer the carried ones twice', !/Still open from this week/.test(sec) && /Run 3 times/.test(sec), sec);
  await page.evaluate(() => closeReviewView());

  // 9. Sync and his other things
  const merged = await page.evaluate(() => {
    const a = { weekItems: [{ id: 'wx', week: '2026-12-13', text: 'From the phone', work: false, slots: [], order: 9, createdAt: '2026-12-13T22:00:00Z' }],
      meta: { updated_at: '2026-12-13T22:00:00Z', tombstones: {} } };
    const out = mergeStates(JSON.parse(JSON.stringify(state)), a, null);
    return out.weekItems.some(i => i.id === 'wx') && out.weekItems.length === state.weekItems.length + 1;
  });
  check('week items from two devices both survive a sync merge', merged);
  const keptGone = await page.evaluate(() => {
    const it = { id: 'wgone', week: '2026-12-13', text: 'Gone on this phone', work: false, slots: [], order: 8, createdAt: '2026-12-13T21:00:00Z' };
    const here = JSON.parse(JSON.stringify(state));
    here.meta.tombstones['weekItems:wgone'] = '2026-12-13T23:00:00Z';
    const there = { weekItems: [it], meta: { updated_at: '2026-12-13T22:00:00Z', tombstones: {} } };
    return !mergeStates(here, there, null).weekItems.some(i => i.id === 'wgone');
  });
  check('an item deleted on one device stays deleted after a sync merge', keptGone);

  // 10a. v135: which habit is Work, by itself
  const pick = await page.evaluate(() => {
    const save = JSON.parse(JSON.stringify(state.blocks));
    const hab = (id, label) => ({ id, spaceId: 'sp-life', order: 5, createdAt: '2026-11-01T00:00:00Z', label, type: 'checkbox', recurrence: { kind: 'daily' }, checks: {} });
    const run = labels => { state.blocks = labels.map((l, i) => hab('h' + i, l)); weekWorkAutoPick(); const b = weekWorkBlock(); return b ? b.label : null; };
    const out = {
      exact: run(['Workout', 'Work', 'BSI work']),
      fuzzy: run(['Workout', 'Office work']),
      none: run(['Workout', 'Homework', 'Work out', 'Read']),
      two: run(['Office work', 'BSI work']),
    };
    state.blocks = save;
    return out;
  });
  check('v135: a habit named Work wins; else the one with "work" in its name; never Workout, Homework or Work out; two of them picks neither',
    pick.exact === 'Work' && pick.fuzzy === 'Office work' && pick.none === null && pick.two === null, JSON.stringify(pick));
  await page.evaluate(() => openWeekView());
  await page.selectOption('#week-work-block', '');
  await page.evaluate(() => { render(); renderWeek(); });
  check('v135: choosing "No habit" sticks, even after the app redraws', await page.evaluate(() => !weekWorkBlock() && findBlock('b-work').weekWorkNo === true
    && !/No habit named Work/.test(document.getElementById('week-body').textContent)));
  await page.selectOption('#week-work-block', 'b-work');
  check('v135: picking it again turns it back on', await page.evaluate(() => findBlock('b-work').needsWeekWork === true && !findBlock('b-work').weekWorkNo && !findBlock('b-work').weekWorkAuto));
  check('v135: with no Work habit, the page says to pick one', await page.evaluate(() => {
    const save = JSON.parse(JSON.stringify(state.blocks));
    state.blocks = [{ id: 'hr', spaceId: 'sp-life', order: 5, createdAt: '2026-11-01T00:00:00Z', label: 'Read', type: 'checkbox', recurrence: { kind: 'daily' }, checks: {} }];
    renderWeek();
    const ok = /No habit named Work\. Pick the one that's for work\./.test(document.getElementById('week-body').textContent);
    state.blocks = save; renderWeek();
    return ok; }));
  const words = await page.evaluate(() => ['8 hours of BSI work', 'Send client invoices', 'RecoverIQ demo for 2 shops', 'Work on my jump shot',
    'Work out 3 times', '6 hours of work', 'Finish homework', 'List 5 bats'].map(t => weekLooksWork(t, weekParse(t).cat)));
  check('v135: work from the words: BSI, clients, invoices, RecoverIQ and hours of work are; "work on", "work out", homework and bats aren\'t',
    words.join() === 'true,true,true,false,false,true,false,false', words.join());
  check('v135: hours in his business category are work whatever the words, and his own No stays no', await page.evaluate(() =>
    weekLooksWork('3 hours of shop calls', 'business') === true && weekLooksWork('3 hours of shop calls', 'school') === false
    && weekNewItem('x1', '2026-12-13', 'Send client invoices', false, 1).work === false && weekNewItem('x2', '2026-12-13', 'Send client invoices', null, 1).work === true));
  r = await apply({ op_id: 'aw-1', op: 'add_week_item', payload: { text: 'Send client invoices' } });
  const r2 = await apply({ op_id: 'aw-2', op: 'add_week_item', payload: { text: 'Call mom', work: true } });
  const r3 = await apply({ op_id: 'aw-3', op: 'add_week_item', payload: { text: 'Fold laundry', work: false } });
  check('v135: a bot\'s item is work by its words, or when it says so', r.status === 'applied' && r2.status === 'applied' && r3.status === 'applied'
    && await page.evaluate(() => findWeekItem('aw-1').work === true && findWeekItem('aw-2').work === true && findWeekItem('aw-3').work === false));
  await page.evaluate(() => { for (const id of ['aw-1', 'aw-2', 'aw-3']) weekDelete(id); saveState(); });

  // 10b. v137 (Dec 14, Jase after his Hub review: "it never sent the list"): the Hub carries and drops like the app
  await page.evaluate(() => {
    weekItemsList().push({ id: 'h-old1', week: '2027-02-07', text: 'Send client invoices', work: false, slots: [], order: 1, createdAt: '2027-02-07T23:00:00Z' },
      { id: 'h-old2', week: '2027-02-07', text: 'List 5 bats', work: false, slots: [], order: 2, createdAt: '2027-02-07T23:00:00Z' },
      { id: 'h-old3', week: '2027-02-07', text: 'Clean the car', work: false, slots: [], order: 3, createdAt: '2027-02-07T23:00:00Z' });
  });
  check('v137: before the Hub does anything, all three are offered', JSON.stringify(await page.evaluate(() => weekReviewOpen('2027-02-14').map(i => i.id))) === '["h-old1","h-old2","h-old3"]');
  r = await apply({ op_id: 'h-c1', op: 'add_week_item', payload: { text: 'Send client invoices', work: false, week: '2027-02-14', carried_from: 'h-old1' } });
  check('v137: a carried item keeps where it came from and its own Work setting', r.status === 'applied' && await page.evaluate(() => {
    const it = findWeekItem('h-c1'); return it.week === '2027-02-14' && it.carriedFrom === 'h-old1' && it.work === false; }));
  r = await apply({ op_id: 'h-c2', op: 'add_week_item', payload: { text: 'x', week: '2027-02-14', carried_from: 'nope' } });
  check('v137: carrying an item that isn\'t there is refused', r.status === 'rejected' && await page.evaluate(() => !findWeekItem('h-c2')));
  r = await apply({ op_id: 'h-d1', op: 'edit_week_item', payload: { item_id: 'h-old2', set: { dropped_for: '2027-02-14' } } });
  check('v137: a dropped item is marked for that night', r.status === 'applied' && await page.evaluate(() => findWeekItem('h-old2').droppedFor === '2027-02-14'));
  check('v137: the app\'s own review doesn\'t offer them again', JSON.stringify(await page.evaluate(() => weekReviewOpen('2027-02-14').map(i => i.id))) === '["h-old3"]');
  r = await apply({ op_id: 'h-d2', op: 'edit_week_item', payload: { item_id: 'h-old2', set: { dropped_for: null } } });
  check('v137: Undo of a drop puts it back on offer', r.status === 'applied' && await page.evaluate(() => !('droppedFor' in findWeekItem('h-old2'))
    && weekReviewOpen('2027-02-14').some(i => i.id === 'h-old2')));
  r = await apply({ op_id: 'h-d3', op: 'edit_week_item', payload: { item_id: 'h-old2', set: { dropped_for: 'Sunday' } } });
  const r4 = await apply({ op_id: 'h-c4', op: 'add_week_item', payload: { text: 'Call 2 brokers about the bundle', week: '2027-02-14' } });
  check('v137: a bad date is refused; a new item from the Hub still goes by its words', r.status === 'rejected' && r4.status === 'applied'
    && await page.evaluate(() => findWeekItem('h-c4').work === false && !findWeekItem('h-c4').carriedFrom));
  await page.evaluate(() => { for (const id of ['h-old1', 'h-old2', 'h-old3', 'h-c1', 'h-c4']) weekDelete(id); saveState(); });

  // 10c. v138 (Dec 14: four things typed in one line became one item)
  const parts = await page.evaluate(() => [
    weekSplitText('List all my bats, work 25 hours on BSI, get my Roblox channel and game going, figure out a plan with Jake on trading.'),
    weekSplitText('Save $1,000\nCall mom; and text Jake'), weekSplitText(' , ; \n'), weekSplitText('One thing')]);
  check('v138: a typed line splits at commas, new lines and semicolons; "1,000" stays whole; each starts with a capital',
    JSON.stringify(parts) === JSON.stringify([['List all my bats', 'Work 25 hours on BSI', 'Get my Roblox channel and game going', 'Figure out a plan with Jake on trading'],
      ['Save $1,000', 'Call mom', 'Text Jake'], [], ['One thing']]), JSON.stringify(parts));
  const before = await page.evaluate(() => { openWeekView(); return weekItemsFor(activeWeekKey()).length; });
  await page.fill('#week-add-input', 'List all my bats, work 25 hours on BSI, get my Roblox channel and game going');
  await page.click('#week-add-btn');
  const added = await page.evaluate(() => weekItemsFor(activeWeekKey()).slice(-3).map(i => ({ t: i.text, w: i.work, h: i.target })));
  check('v138: the week page adds them as separate items; only BSI is work, and only it has hours',
    JSON.stringify(added) === JSON.stringify([{ t: 'List all my bats', w: false, h: null }, { t: 'Work 25 hours on BSI', w: true, h: 25 }, { t: 'Get my Roblox channel and game going', w: false, h: null }])
    && await page.evaluate(n => weekItemsFor(activeWeekKey()).length === n + 3, before), JSON.stringify(added));
  check('v138: the box says commas make separate items, and takes a long line', await page.evaluate(() => {
    const el = document.getElementById('week-add-input'); return /commas make separate items/.test(el.placeholder) && el.maxLength >= 1200; }));
  await page.evaluate(() => { for (const it of weekItemsFor(activeWeekKey()).slice(-3)) weekDelete(it.id); saveState(); closeWeekView(); });

  // 10. Edges
  check('a number of hours over a week\'s worth isn\'t hours', await page.evaluate(() => weekParse('200 hours of reading').target === null));
  check('"Other" isn\'t a category an hours item counts', await page.evaluate(() => weekParse('2 hours of other stuff').cat === null && weekParse('2 hours of other stuff').target === 2));
  const edge = await page.evaluate(() => {
    const it = { id: 'e-h', week: '2026-12-06', text: '4 hours of study', work: false, target: 4, unit: 'h', cat: 'school', slots: [], order: 1 };
    const save = { tl: state.timeLog, fs: state.focusSessions };
    state.timeLog = [{ id: 'x1', start: '2026-12-08T14:00:00.000Z', end: '2026-12-08T17:00:00.000Z', cat: 'school', note: '' },
                     { id: 'x2', start: '2026-12-09T14:00:00.000Z', end: '2026-12-09T15:00:00.000Z', cat: 'other', tags: ['school'], note: '' }];
    state.focusSessions = [{ id: 'y1', type: 'ft_school', start: '2026-12-08T15:00:00.000Z', end: '2026-12-08T16:00:00.000Z' },
                           { id: 'y2', type: 'ft_school', start: '2026-12-10T14:00:00.000Z', end: '2026-12-10T15:00:00.000Z',
                             pauses: [{ from: '2026-12-10T14:30:00.000Z', to: '2026-12-10T15:00:00.000Z' }] }];
    const st = weekItemState(it, Date.parse('2026-12-10T20:00:00Z'));
    state.timeLog = save.tl; state.focusSessions = save.fs;
    return st;
  });
  check('hours count a tagged entry, a session inside logged time once, and leave pauses out; enough hours is done',
    edge.have === 4.5 && edge.done === true, JSON.stringify(edge));
  check('a goal\'s week with no tasks this week isn\'t done', await page.evaluate(() => {
    goalsList().push({ id: 'g-empty', name: 'Empty', why: '', habitIds: [], createdAt: '2026-12-09T00:00:00Z', doc: { title: 'E', url: '' }, outline: [{ tab: 'This week', section: '', ids: [] }] });
    return weekItemState({ id: 'e-g', goalId: 'g-empty', goalTab: 'this week' }).done === false; }));
  const workDays = await page.evaluate(() => {
    const it = weekAdd('Send the invoices', true, '2026-12-06');
    it.doneDate = '2026-12-09';
    const out = { other: weekWorkDoneOn('2026-12-08'), that: weekWorkDoneOn('2026-12-09') };
    it.doneDate = null;
    return out;
  });
  check('a work item checked off another day doesn\'t count for today', workDays.other === false && workDays.that === true, JSON.stringify(workDays));
  check('a Work check that counts never stays held too', await page.evaluate(() => {
    const b = findBlock('b-work');
    b.heldChecks = b.heldChecks || {}; b.heldChecks['2026-11-21'] = true;
    setBlockCheck(b, '2026-11-21');
    return !!b.checks['2026-11-21'] && !b.heldChecks['2026-11-21']; }));
  check('a bot checking off a work item lets held Work count right away', await page.evaluate(() => {
    const b = findBlock('b-work');
    clearBlockCheck(b, '2026-12-10');
    for (const i of weekItemsList()) if (i.work && i.doneDate === '2026-12-10') i.doneDate = null;
    state.timeLog = state.timeLog.filter(e => !(e.cat === 'business'));
    return setBlockCheck(b, '2026-12-10') === 'held';
  }));
  const wid = await page.evaluate(() => weekItemsList().find(i => i.work && !i.doneDate && !i.target).id);
  r = await apply({ op_id: 'cw-late', op: 'check_week_item', payload: { item_id: wid, date: '2026-12-10' } });
  check('(the Work check moved before anything else ran)', r.status === 'applied' && await page.evaluate(() => !!findBlock('b-work').checks['2026-12-10']));
  check('yesterday\'s held Work counts once time for a work item is logged for yesterday', await page.evaluate(() => {
    const b = findBlock('b-work');
    const y = addDays(todayDate(), -1);
    weekAdd('6 hours of BSI work', true, activeWeekKey(y));
    b.heldChecks[y] = true; delete (b.checks || {})[y];
    state.timeLog.push({ id: 'yest', start: new Date(upAt(y, '15:00')).toISOString(), end: new Date(upAt(y, '16:00')).toISOString(), cat: 'business', note: '' });
    render();
    return !!b.checks[y] && !b.heldChecks[y]; }));
  check('choosing another habit for Work drops the old one\'s held checks (they never counted)', await page.evaluate(() => {
    const b = findBlock('b-work');
    b.heldChecks = { '2026-12-01': true };
    setWeekWorkBlock('');
    const ok = !b.needsWeekWork && !b.heldChecks && !b.checks['2026-12-01'];
    setWeekWorkBlock('b-work');
    return ok; }));
  check('no page errors', errors.length === 0, errors.join(' | '));
  console.log(`\n${pass} passed, ${fail} failed`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
