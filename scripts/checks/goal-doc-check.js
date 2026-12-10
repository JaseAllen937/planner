// v133 (Dec 9). Jase: "dont make it a to-do, make it in the goals section, and make it format in a similar way to how
// the doc has it". The goal bot on his PC keeps a goal that follows a doc (the BSI doc): the doc's headings with its
// tasks in the doc's order, checked ones struck through, a line saying it follows the doc. It sends changes through
// the agent inbox like the other bots.
// Run: node scripts/checks/goal-doc-check.js http://127.0.0.1:8790/index.html
const { chromium } = require('playwright');
const APP = process.argv[2] || 'http://127.0.0.1:8790/index.html';
let pass = 0, fail = 0;
const check = (name, ok, extra) => { if (ok) { pass++; console.log('PASS ' + name); } else { fail++; console.log('FAIL ' + name + (extra ? ' :: ' + extra : '')); } };
const NOW = '2026-12-09T21:00:00';
const URL_ = 'https://docs.google.com/document/d/1JnCne_0yXjviOX2Ki9YfhPJ-QzM1hTSZs334XruGYIc/edit';

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.clock.install({ time: new Date(NOW) });
  await page.goto(APP);
  await page.waitForFunction(() => typeof state === 'object' && typeof applyInboxRow === 'function' && typeof openGoals === 'function');
  await page.clock.pauseAt(new Date('2026-12-09T21:00:30'));
  await page.evaluate(() => { document.querySelectorAll('.modal.open').forEach(m => m.classList.remove('open')); morningDismissedFor = todayDate(); });
  check('the app is v133 or later', await page.evaluate(() => Number(APP_VERSION.slice(1)) >= 133));

  const apply = (row) => page.evaluate(row => applyInboxRow(Object.assign({ created_at: new Date().toISOString(), source: 'goal-bot' }, row)), row);
  // His own goal, untouched by any of this
  await page.evaluate(() => { goalsList().push({ id: 'mine', name: 'Run a half marathon', why: 'For me', habitIds: [], createdAt: '2026-11-01' });
    goalMilestonesList().push({ id: 'mine-1', goalId: 'mine', text: 'Run 10 miles', doneDate: null, createdAt: '2026-11-01' }); saveState(); });

  // 1. The goal and its tasks
  let r = await apply({ op_id: 'g-bsi', op: 'add_goal', payload: { name: 'BSI', doc: { title: 'BSI doc', url: URL_ } } });
  check('add_goal makes a goal that follows the doc', r.status === 'applied' && r.changed, JSON.stringify(r));
  r = await apply({ op_id: 'g-bsi', op: 'add_goal', payload: { name: 'BSI', doc: { title: 'BSI doc', url: URL_ } } });
  check('the same add_goal twice is one goal', r.status === 'applied' && r.note === 'already present');
  for (const [pay, why] of [[{ name: '' }, 'empty name'], [{ name: 'x'.repeat(81) }, 'long name'], [{ name: 'A', doc: { title: 'D', url: 'javascript:alert(1)' } }, 'a link that isn\'t https'],
    [{ name: 'A', doc: { title: '', url: URL_ } }, 'a doc with no title'], [{ name: 'A', why: 5 }, 'a why that isn\'t text']]) {
    r = await apply({ op_id: 'bad-' + why, op: 'add_goal', payload: pay });
    check('add_goal refuses ' + why, r.status === 'rejected', JSON.stringify(r));
  }
  const tasks = [
    ['t1', 'Finish the website and get Nana’s final OK', null], ['t2', 'Launch: switch the domain, then test the chat live', null],
    ['t3', 'Lock the final logo files', '2026-12-09'], ['t4', 'Add the client and member counts', null],
    ['t5', 'Launch: switch the domain, then test the chat live', null], ['t6', 'Pick the final version', '2026-12-09']];
  for (const [id, text, d] of tasks) {
    r = await apply({ op_id: id, op: 'add_milestone', payload: { goal_id: 'g-bsi', text, done_date: d } });
    if (r.status !== 'applied') check('add_milestone ' + id, false, JSON.stringify(r));
  }
  check('add_milestone adds each task, checked ones already done', await page.evaluate(() =>
    milestonesForGoal('g-bsi').map(m => m.id + (m.doneDate ? '+' : '')).join(',')) === 't1,t2,t3+,t4,t5,t6+');
  r = await apply({ op_id: 'tx', op: 'add_milestone', payload: { goal_id: 'nope', text: 'x' } });
  check('a task for a goal that isn\'t there is refused', r.status === 'rejected' && r.note === 'goal not found');
  r = await apply({ op_id: 'ty', op: 'add_milestone', payload: { goal_id: 'g-bsi', text: 'x', done_date: 'Dec 9' } });
  check('a bad done date is refused', r.status === 'rejected');
  const outline = [
    { tab: 'This week: December 9 to 16', section: '', ids: ['t1', 't2', 't3'] },
    { tab: 'Workstreams', section: '1. Website finalized', ids: ['t4', 't5'] },
    { tab: 'Workstreams', section: '2. Logo finalized', ids: ['t6'] }];
  r = await apply({ op_id: 'e1', op: 'edit_goal', payload: { goal_id: 'g-bsi', set: { outline, readAt: '2026-12-09T20:58:00-05:00' } } });
  check('edit_goal sets the outline and when it was read', r.status === 'applied' && r.changed, JSON.stringify(r));
  r = await apply({ op_id: 'e2', op: 'edit_goal', payload: { goal_id: 'g-bsi', set: { outline, readAt: '2026-12-09T20:58:00-05:00' } } });
  check('the same outline again changes nothing', r.status === 'applied' && r.note === 'already so');
  for (const [set, why] of [[{ outline: [{ tab: 'x', ids: 'abc' }] }, 'an outline group without a list of ids'], [{ outline: 'x' }, 'an outline that isn\'t a list'],
    [{ outline: { tab: 'x', ids: [] } }, 'an outline that is one group, not a list'], [{ name: '' }, 'an empty name'],
    [{ readAt: 'yesterday' }, 'a read time that isn\'t a time'], [{ why: 'x' }, 'a field it doesn\'t take (his Why is his)'], [{}, 'nothing to change']]) {
    r = await apply({ op_id: 'bad-e-' + why, op: 'edit_goal', payload: { goal_id: 'g-bsi', set } });
    check('edit_goal refuses ' + why, r.status === 'rejected', JSON.stringify(r));
  }

  // 2. What he sees
  await page.evaluate(() => openGoals());
  let list = await page.evaluate(() => [...document.querySelectorAll('.goals-row')].map(x => x.textContent.replace(/\s+/g, ' ').trim()));
  check('the list says the BSI goal follows the doc and how many are open, with no tally of done', list.some(t => /BSI Follows BSI doc · 4 open/.test(t)) && !list.some(t => /BSI.*of 6/.test(t)), JSON.stringify(list));
  check('his own goal\'s row is as before', list.some(t => /Run a half marathon 0 linked habits · 0 of 1 milestone/.test(t)), JSON.stringify(list));
  await page.evaluate(() => { goalsSelectedId = 'g-bsi'; goalsView = 'detail'; renderGoals(); });
  const view = () => page.evaluate(() => {
    renderGoals();
    const b = document.getElementById('goals-body');
    const seq = [...b.querySelectorAll('.goals-outline .goals-tab-head, .goals-outline .goals-section-head, .goals-outline .goals-ms-row')].map(el =>
      el.classList.contains('goals-tab-head') ? '# ' + el.textContent.trim() : el.classList.contains('goals-section-head') ? '## ' + el.textContent.trim()
        : (el.classList.contains('done') ? '[x] ' : '[ ] ') + el.querySelector('.goals-ms-text').textContent.trim());
    const struck = [...b.querySelectorAll('.goals-outline .goals-ms-row.done .goals-ms-text')].every(t => getComputedStyle(t).textDecorationLine.includes('line-through'));
    const open = [...b.querySelectorAll('.goals-outline .goals-ms-row:not(.done) .goals-ms-text')].every(t => !getComputedStyle(t).textDecorationLine.includes('line-through'));
    const line = (b.querySelector('.goals-doc-line') || {}).textContent || '';
    const link = b.querySelector('.goals-doc-line a');
    return { seq, struck, open, line: line.replace(/\s+/g, ' ').trim(), href: link && link.getAttribute('href'), target: link && link.getAttribute('target'),
      own: [...b.querySelectorAll('.vault-section')].some(s => /Milestones/.test(s.textContent) && /No milestones yet/.test(s.textContent)),
      why: !!document.getElementById('goals-why-input') };
  });
  let v = await view();
  check('the goal reads like the doc: tab headings, section headings, tasks in the doc\'s order (the same task twice where the doc has it twice)',
    JSON.stringify(v.seq) === JSON.stringify(['# This week: December 9 to 16', '[ ] Finish the website and get Nana’s final OK', '[ ] Launch: switch the domain, then test the chat live',
      '[x] Lock the final logo files', '# Workstreams', '## 1. Website finalized', '[ ] Add the client and member counts', '[ ] Launch: switch the domain, then test the chat live',
      '## 2. Logo finalized', '[x] Pick the final version']), JSON.stringify(v.seq));
  check('checked tasks are struck through like the doc, with no date; open ones aren\'t', v.struck && v.open && !v.seq.some(x => /Dec 9/.test(x)));
  check('it says it follows the doc, links to it in a new tab, and when the goal bot last read it',
    /^Follows BSI doc\. The goal bot reads it every few hours \(last read Wed, Dec 9, 8:58 PM\)\. Changes go in the doc\.$/.test(v.line) && v.href === URL_ && v.target === '_blank', v.line);
  check('the Why box is still his, and Milestones (his own) is still there, empty', v.why && v.own);

  // 3. Checking off, from the bot and by hand
  r = await apply({ op_id: 'c1', op: 'check_milestone', payload: { milestone_id: 't4', date: '2026-12-09' } });
  check('check_milestone checks a task off', r.status === 'applied' && r.changed && await page.evaluate(() => findMilestone('t4').doneDate === '2026-12-09'));
  r = await apply({ op_id: 'c2', op: 'check_milestone', payload: { milestone_id: 't4', date: '2026-12-09' } });
  check('checking a done task again changes nothing', r.status === 'applied' && r.note === 'already checked');
  r = await apply({ op_id: 'c3', op: 'check_milestone', payload: { milestone_id: 't1', date: '2026-12-10' } });
  check('a check-off dated in the future is refused', r.status === 'rejected');
  r = await apply({ op_id: 'u1', op: 'uncheck_milestone', payload: { milestone_id: 't4' } });
  check('uncheck_milestone (Undo) opens it again', r.status === 'applied' && r.changed && await page.evaluate(() => findMilestone('t4').doneDate === null));
  r = await apply({ op_id: 'u2', op: 'uncheck_milestone', payload: { milestone_id: 't4' } });
  check('unchecking an open task changes nothing', r.status === 'applied' && r.note === 'already not done');
  await page.evaluate(() => { goalsSelectedId = 'g-bsi'; goalsView = 'detail'; renderGoals(); });
  await page.click('.goals-ms-row:not(.done) [data-gact="toggle-ms"][data-id="t1"]');
  check('he can still check a task off by hand', await page.evaluate(() => !!findMilestone('t1').doneDate));
  v = await view();
  check('and it shows struck through in its place', v.seq[1] === '[x] Finish the website and get Nana’s final OK' && v.struck);

  // 4. Edit, delete, restore
  r = await apply({ op_id: 'm1', op: 'edit_milestone', payload: { milestone_id: 't2', set: { text: 'Launch: switch benefitsupport.biz, then test the chat' } } });
  check('edit_milestone changes a task\'s words', r.status === 'applied' && await page.evaluate(() => findMilestone('t2').text.startsWith('Launch: switch benefitsupport')));
  r = await apply({ op_id: 'm2', op: 'edit_milestone', payload: { milestone_id: 't2', set: { doneDate: '2026-12-09' } } });
  check('edit_milestone only takes the words', r.status === 'rejected');
  r = await apply({ op_id: 'm3', op: 'edit_milestone', payload: { milestone_id: 't4', set: { text: 'New words', doneDate: '2026-12-09' } } });
  check('words plus anything else is refused whole', r.status === 'rejected' && await page.evaluate(() => findMilestone('t4').text === 'Add the client and member counts'));
  const rec = await page.evaluate(() => JSON.parse(JSON.stringify(findMilestone('t5'))));
  r = await apply({ op_id: 'd1', op: 'delete_milestone', payload: { milestone_id: 't5' } });
  check('delete_milestone takes a task off and it stays off', r.status === 'applied' && await page.evaluate(() => !findMilestone('t5') && !!state.meta.tombstones['goalMilestones:t5']));
  r = await apply({ op_id: 't5', op: 'add_milestone', payload: { goal_id: 'g-bsi', text: 'x' } });
  check('a task id that was deleted is never added back', r.status === 'applied' && r.note === 'deleted in app' && await page.evaluate(() => !findMilestone('t5')));
  v = await view();
  check('a deleted task drops out of its section', !v.seq.includes('[ ] Launch: switch the domain, then test the chat live') && v.seq.includes('## 1. Website finalized'));
  r = await apply({ op_id: 'rs1', op: 'restore_milestone', payload: { record: rec } });
  check('restore_milestone (Undo of a delete) puts it back as a copy', r.status === 'applied' && await page.evaluate(() => findMilestone('rs1') && findMilestone('rs1').goalId === 'g-bsi'));
  v = await view();
  check('a restored copy shows under Milestones until the next read places it', v.seq.length === 9 && await page.evaluate(() =>
    [...document.querySelectorAll('#goals-body .vault-section')].some(s => /Milestones/.test(s.textContent) && /Launch: switch the domain/.test(s.textContent))));

  r = await apply({ op_id: 'd6', op: 'delete_milestone', payload: { milestone_id: 't6' } });
  v = await view();
  check('a heading with no tasks left isn\'t shown', r.status === 'applied' && !v.seq.includes('## 2. Logo finalized') && v.seq.includes('## 1. Website finalized'), JSON.stringify(v.seq));

  // 5. His own goal never changes, and the bot can't reach it by accident
  check('his own goal and milestone are exactly as they were', await page.evaluate(() => {
    const g = findGoal('mine'), m = findMilestone('mine-1');
    return g.name === 'Run a half marathon' && g.why === 'For me' && !g.doc && !g.outline && m.text === 'Run 10 miles' && m.doneDate === null; }));

  // 6. Deleting the goal (Undo of the whole first read): it and its tasks, never back
  r = await apply({ op_id: 'dg', op: 'delete_goal', payload: { goal_id: 'g-bsi' } });
  check('delete_goal takes the goal and all its tasks off', r.status === 'applied' && await page.evaluate(() => !findGoal('g-bsi') && milestonesForGoal('g-bsi').length === 0
    && !!state.meta.tombstones['goals:g-bsi'] && !!state.meta.tombstones['goalMilestones:t1']));
  r = await apply({ op_id: 'g-bsi', op: 'add_goal', payload: { name: 'BSI' } });
  check('a goal he deleted is never added back under its id', r.status === 'applied' && r.note === 'deleted in app' && await page.evaluate(() => !findGoal('g-bsi')));
  r = await apply({ op_id: 'z1', op: 'add_milestone', payload: { goal_id: 'g-bsi', text: 'late' } });
  check('a task for a deleted goal is refused', r.status === 'rejected');
  r = await apply({ op_id: 'rs2', op: 'restore_milestone', payload: { record: rec } });
  check('a task can\'t be restored into a deleted goal', r.status === 'rejected' && r.note === 'goal not found');

  // 7. A finished goal task on the focus session it lines up with (Jase: "normally it will line up to a focus session")
  await page.evaluate(() => { state.focusSessions = state.focusSessions || [];
    state.focusSessions.push({ id: 'fs1', date: '2026-12-09', start: '2026-12-09T14:52:00.000Z', end: '2026-12-09T16:30:00.000Z', done: 'site copy' }); saveState(); });
  r = await apply({ op_id: 'fd1', op: 'set_focus_done', payload: { session_id: 'fs1', done: 'site copy; BSI: Add the client and member counts', old: 'site copy' } });
  check('set_focus_done adds to what a session got done, his words first', r.status === 'applied' && r.changed
    && await page.evaluate(() => state.focusSessions.find(s => s.id === 'fs1').done === 'site copy; BSI: Add the client and member counts'));
  r = await apply({ op_id: 'fd2', op: 'set_focus_done', payload: { session_id: 'fs1', done: 'site copy; BSI: Add the client and member counts' } });
  check('the same text again changes nothing', r.status === 'applied' && r.note === 'already so');
  check('the calendar shows it under the session', await page.evaluate(() =>
    upSegments('2026-12-09').some(g => g.kind === 'focus' && g.id === 'fs1' && g.sub === 'site copy; BSI: Add the client and member counts')));
  r = await apply({ op_id: 'fd3', op: 'set_focus_done', payload: { session_id: 'fs1', done: 'x'.repeat(1001) } });
  check('more than the box holds is refused', r.status === 'rejected' && r.note === 'invalid done');
  r = await apply({ op_id: 'fd4', op: 'set_focus_done', payload: { session_id: 'nope', done: 'x' } });
  check('a session that isn\'t there is refused', r.status === 'rejected' && r.note === 'session not found');
  r = await apply({ op_id: 'fd5', op: 'set_focus_done', payload: { session_id: 'fs1', done: 'site copy' } });
  check('Undo puts his words back as they were', r.status === 'applied' && await page.evaluate(() => state.focusSessions.find(s => s.id === 'fs1').done === 'site copy'));
  r = await apply({ op_id: 'fd6', op: 'set_focus_done', payload: { session_id: 'fs1', done: '' } });
  check('an empty text clears it', r.status === 'applied' && await page.evaluate(() => !('done' in state.focusSessions.find(s => s.id === 'fs1'))));
  check('the "What did you get done?" box holds the same as the bot may send', await page.evaluate(() => FOCUS_DONE_MAX === 1000));

  // 8. Inbox order and an older copy of the app
  check('in one batch a goal goes in before its tasks and comes off after them', await page.evaluate(() =>
    INBOX_RANK.add_goal < 1 && INBOX_RANK.delete_goal > 1));
  check('goal changes an older copy turned away as unknown are tried again', await page.evaluate(() =>
    ['add_goal', 'edit_goal', 'delete_goal', 'add_milestone', 'edit_milestone', 'check_milestone', 'uncheck_milestone', 'delete_milestone', 'restore_milestone', 'set_focus_done']
      .every(op => INBOX_V104_OPS.includes(op))));
  // A goal with a doc survives a sync merge as is (doc, outline and readAt are plain fields of the goal record)
  const merged = await page.evaluate(() => {
    const a = { goals: [{ id: 'g2', name: 'X', why: '', habitIds: [], createdAt: '2026-12-09T20:00:00Z', doc: { title: 'D', url: 'https://x.y' }, outline: [{ tab: 'T', section: '', ids: ['k'] }], readAt: '2026-12-09T20:00:00Z' }],
      goalMilestones: [{ id: 'k', goalId: 'g2', text: 'K', doneDate: null, createdAt: '2026-12-09T20:00:00Z' }], meta: { updated_at: '2026-12-09T20:00:00Z', tombstones: {} } };
    const out = mergeStates(JSON.parse(JSON.stringify(state)), a, null);
    const g = out.goals.find(x => x.id === 'g2');
    return g && g.doc && g.doc.url === 'https://x.y' && g.outline[0].ids[0] === 'k' && out.goalMilestones.some(m => m.id === 'k');
  });
  check('a goal that follows a doc comes through a sync merge with its doc, outline and tasks', merged);

  check('no page errors', errors.length === 0, errors.join(' | '));
  console.log(`\n${pass} passed, ${fail} failed`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
