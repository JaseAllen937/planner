// v139 (Dec 14). Jase: "I like the categories but they are too broad to accurately describe. What is tracking but can
// make specific categories itself based off what I say". Projects: a specific level under his categories, made by the
// PC's project sorter from his words. He never picks one. Hours can count by project ("25 hours on BSI").
// Run: node scripts/checks/projects-check.js http://127.0.0.1:8790/index.html
const { chromium } = require('playwright');
const APP = process.argv[2] || 'http://127.0.0.1:8790/index.html';
let pass = 0, fail = 0;
const check = (name, ok, extra) => { if (ok) { pass++; console.log('PASS ' + name); } else { fail++; console.log('FAIL ' + name + (extra ? ' :: ' + extra : '')); } };

(async () => {
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.clock.install({ time: new Date('2026-12-14T15:00:00') });
  await page.goto(APP);
  await page.waitForFunction(() => typeof state === 'object' && typeof applyInboxRow === 'function');
  await page.clock.pauseAt(new Date('2026-12-14T15:00:30'));
  await page.evaluate(() => { document.querySelectorAll('.modal.open').forEach(m => m.classList.remove('open')); morningDismissedFor = todayDate(); });
  check('the app is v139 or later', await page.evaluate(() => Number(APP_VERSION.slice(1)) >= 139));
  const apply = row => page.evaluate(row => applyInboxRow(Object.assign({ created_at: new Date().toISOString(), source: 'projects' }, row)), row);
  const iso = (d, t) => new Date(`${d}T${t}:00`).toISOString();

  // His logged time this morning: three Business stretches about three different things, one Rest / fun
  await page.evaluate(({ e1, e2, e3, e4 }) => {
    state.timeLog = [
      { id: 't1', start: e1[0], end: e1[1], cat: 'business', note: 'Working on the agenda app', by: 'jase', createdAt: e1[0] },
      { id: 't2', start: e2[0], end: e2[1], cat: 'business', note: 'Calls about the BSI bundle', by: 'jase', createdAt: e2[0] },
      { id: 't3', start: e3[0], end: e3[1], cat: 'business', note: 'Roblox idea, cleaning room and bsi', by: 'jase', createdAt: e3[0] },
      { id: 't4', start: e4[0], end: e4[1], cat: 'rest', note: 'Chess', by: 'jase', createdAt: e4[0] }];
    saveState();
  }, { e1: [iso('2026-12-14', '08:00'), iso('2026-12-14', '10:00')], e2: [iso('2026-12-14', '10:00'), iso('2026-12-14', '11:00')],
       e3: [iso('2026-12-14', '11:00'), iso('2026-12-14', '12:30')], e4: [iso('2026-12-14', '12:30'), iso('2026-12-14', '13:00')] });

  // 1. The sorter makes projects and files entries
  let r = await apply({ op_id: 'p-agenda', op: 'add_time_project', payload: { label: 'AgendaAI', cat: 'business', words: ['agenda app', 'planner', 'kjsvault'] } });
  const r2 = await apply({ op_id: 'p-bsi', op: 'add_time_project', payload: { label: 'BSI', cat: 'business', words: ['benefit support'] } });
  const r3 = await apply({ op_id: 'p-roblox', op: 'add_time_project', payload: { label: 'Roblox game', cat: 'business', words: ['roblox'] } });
  check('a project is made under a category', r.status === 'applied' && r2.status === 'applied' && r3.status === 'applied'
    && await page.evaluate(() => timeProject('p-agenda').cat === 'business' && timeProject('p-agenda').words.join() === 'agenda app,planner,kjsvault'));
  r = await apply({ op_id: 'p-dup', op: 'add_time_project', payload: { label: 'agendaai' } });
  check('two projects can\'t have one name', r.status === 'rejected');
  r = await apply({ op_id: 'p-bad', op: 'add_time_project', payload: { label: 'X', cat: 'nope' } });
  check('a project needs a real category (or none)', r.status === 'rejected');
  r = await apply({ op_id: 'p-again', op: 'add_time_project', payload: { label: 'AgendaAI 2' } });
  const again = await apply({ op_id: 'p-again', op: 'add_time_project', payload: { label: 'AgendaAI 2' } });
  check('the same change twice makes one project', r.status === 'applied' && again.status === 'applied' && again.note === 'already present'
    && await page.evaluate(() => timeProjectsLive().filter(p => p.id === 'p-again').length === 1), JSON.stringify(again));
  r = await apply({ op_id: 's1', op: 'set_entry_project', payload: { entries: [{ entry_id: 't1', project_id: 'p-agenda' }, { entry_id: 't2', project_id: 'p-bsi' },
    { entry_id: 't3', project_id: 'p-roblox' }, { entry_id: 'gone', project_id: 'p-bsi' }] } });
  check('entries get their projects (one that isn\'t there is skipped)', r.status === 'applied'
    && await page.evaluate(() => ['t1', 't2', 't3'].map(id => state.timeLog.find(e => e.id === id).project).join() === 'p-agenda,p-bsi,p-roblox'
      && !!state.timeLog.find(e => e.id === 't1').updatedAt));
  r = await apply({ op_id: 's2', op: 'set_entry_project', payload: { entries: [{ entry_id: 't1', project_id: 'p-agenda' }] } });
  check('setting it again changes nothing', r.status === 'applied' && r.note === 'already so', JSON.stringify(r));
  r = await apply({ op_id: 's3', op: 'set_entry_project', payload: { entries: [{ entry_id: 't1', project_id: 'nope' }] } });
  const r4 = await apply({ op_id: 's4', op: 'set_entry_project', payload: { entries: [] } });
  check('an unknown project or an empty list is refused', r.status === 'rejected' && r4.status === 'rejected');

  // 2. What he sees
  const cal = await page.evaluate(() => upSegments(todayDate()).filter(s => s.kind === 'entry').map(s => s.label));
  check('the calendar says "Business · AgendaAI"', cal.includes('Business · AgendaAI') && cal.includes('Business · BSI') && cal.includes('Rest / fun'), JSON.stringify(cal));
  const sofar = await page.evaluate(() => { upView = 'day'; return upSoFarHtml(todayDate(), Date.now()); });
  check('the day\'s summary splits Business by project', /Business 4h 30m<small class="up-legend-proj">: AgendaAI 2h, Roblox game 1h 30m, BSI 1h<\/small>/.test(sofar), sofar.replace(/\s+/g, ' ').slice(0, 600));

  // 3. v140 (Dec 16, "also remove the auto topic picker completely now that AI puts it into a category"): the words
  // sheet no longer picks a project or category from his words; the sorter on his PC files them
  const sheet = await page.evaluate(() => {
    openGapSheet({ mode: 'gap', gap: { date: todayDate(), start: Date.now() - 30 * 60000, end: Date.now() - 60000 }, n: 1 });
    const ta = document.getElementById('gap-note');
    ta.value = 'Fixed the planner sync bug';
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    return { line: !!document.querySelector('.gap-project'), cat: gapState.cat };
  });
  check('as he types, the sheet shows no project and picks no category', sheet.line === false && sheet.cat === null, JSON.stringify(sheet));
  await page.click('[data-gap-act="save"]');
  const saved = await page.evaluate(() => { const e = state.timeLog[state.timeLog.length - 1]; return { note: e.note, project: e.project || null, cat: e.cat, from: e.catFrom }; });
  check('saving keeps his words for the sorter: no project yet, Other until it picks', saved.project === null && saved.cat === 'other' && saved.from === 'words', JSON.stringify(saved));
  const edited = await page.evaluate(() => {
    const was = state.timeLog.find(x => x.id === 't4').cat;
    openGapSheet({ mode: 'edit', entryId: 't4' });
    const ta = document.getElementById('gap-note');
    ta.value = 'BSI calls, then chess';
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector('[data-gap-act="save"]').click();
    const e = state.timeLog.find(x => x.id === 't4');
    return { project: e.project || null, cat: e.cat, was, from: e.catFrom || null };
  });
  check('changing an entry\'s words takes its project out for the sorter to refile, and keeps the category he gave it', edited.project === null && edited.cat === edited.was && edited.from === null, JSON.stringify(edited));
  check('a removed project never shows, even if a copy of it is still around', await page.evaluate(() => {
    state.timeProjects.push({ id: 'p-ghost', label: 'Ghost', cat: 'business', words: [] });
    state.meta.tombstones['timeProjects:p-ghost'] = new Date().toISOString();
    const ok = !timeProject('p-ghost') && !timeProjectFromWords('ghost town');
    state.timeProjects = state.timeProjects.filter(p => p.id !== 'p-ghost');
    return ok; }));
  const first = await page.evaluate(() => ['Roblox idea, cleaning room and bsi', 'nothing here', 'kjsvault deploy', 'bsis and robloxian']
    .map(t => (timeProjectFromWords(t) || {}).label || null));
  check('the first thing his words name wins; whole words only', JSON.stringify(first) === '["Roblox game",null,"AgendaAI",null]', JSON.stringify(first));

  // 4. Hours by project: "Work 25 hours on BSI" counts BSI, not all of Business
  const hours = await page.evaluate(() => {
    const it = weekNewItem('wk-bsi', '2026-12-13', 'Work 25 hours on BSI', null, 1);
    const it2 = weekNewItem('wk-biz', '2026-12-13', '10 hours of business', null, 2);
    state.focusSessions = [{ id: 'f1', type: 'ft_none', start: new Date('2026-12-14T13:00:00').toISOString(), end: new Date('2026-12-14T13:30:00').toISOString(), done: 'BSI: sent the deck' }];
    const a = weekItemState(it), b = weekItemState(it2);
    state.focusSessions = [];
    return { a: a.label, b: b.label };
  });
  check('an hours item that names a project counts that project (and a focus session that names it)', hours.a === '1.5 of 25 h BSI', JSON.stringify(hours));
  // v140: the half hour saved above from his words alone waits for the sorter, so it isn't Business yet
  check('an hours item for the whole category still counts all of it', hours.b === '4.5 of 10 h Business', JSON.stringify(hours));

  // 5. Changing and removing
  r = await apply({ op_id: 'e1', op: 'edit_time_project', payload: { project_id: 'p-roblox', set: { label: 'Roblox', words: ['roblox', 'my channel'] } } });
  check('a project can be renamed and given words', r.status === 'applied' && await page.evaluate(() => timeProject('p-roblox').label === 'Roblox'
    && upSegments(todayDate()).some(s => s.label === 'Business · Roblox')));
  r = await apply({ op_id: 'e2', op: 'edit_time_project', payload: { project_id: 'p-roblox', set: { label: 'BSI' } } });
  const e3 = await apply({ op_id: 'e3', op: 'edit_time_project', payload: { project_id: 'p-roblox', set: { color: 'red' } } });
  check('a rename can\'t take another project\'s name, and only known fields change', r.status === 'rejected' && e3.status === 'rejected');
  r = await apply({ op_id: 'd1', op: 'delete_time_project', payload: { project_id: 'p-roblox' } });
  check('removing a project takes it off its entries; the entries stay', r.status === 'applied' && await page.evaluate(() =>
    !timeProject('p-roblox') && !('project' in state.timeLog.find(e => e.id === 't3')) && state.timeLog.some(e => e.id === 't3')
    && !!state.meta.tombstones['timeProjects:p-roblox']));
  r = await apply({ op_id: 'u1', op: 'add_time_project', payload: { label: 'Roblox', cat: 'business', words: ['roblox'], entries: ['t3'] } });
  check('Undo of a removal brings it back with its entries', r.status === 'applied' && await page.evaluate(() => state.timeLog.find(e => e.id === 't3').project === 'u1'));
  check('a removed project\'s own id can\'t come back', (await apply({ op_id: 'p-roblox', op: 'add_time_project', payload: { label: 'Zed' } })).note === 'deleted in app');

  // 6. Sync and safety
  const merged = await page.evaluate(() => {
    const here = JSON.parse(JSON.stringify(state));
    const there = { timeProjects: [{ id: 'p-other', label: 'Trading', cat: 'business', words: [], createdAt: '2026-12-14T09:00:00Z' }],
      meta: { updated_at: '2026-12-14T09:00:00Z', tombstones: { 'timeProjects:p-bsi': '2026-12-14T23:59:00Z' } } };
    const m = mergeStates(here, there, null);
    return { ids: asArray(m.timeProjects).map(p => p.id).sort() };
  });
  check('projects from two devices merge, and a removed one stays removed', merged.ids.includes('p-other') && merged.ids.includes('p-agenda') && !merged.ids.includes('p-bsi'), JSON.stringify(merged));
  const safe = await page.evaluate(async () => {
    applyInboxRow({ op_id: 'x1', op: 'add_time_project', created_at: new Date().toISOString(), payload: { label: '<img src=x onerror=alert(1)>', cat: 'business', words: ['<b>x</b>'] } });
    state.timeLog.push({ id: 'tx', start: new Date(Date.now() - 600000).toISOString(), end: new Date(Date.now() - 300000).toISOString(), cat: 'business', note: 'x', project: 'x1', by: 'jase' });
    upView = 'day'; renderUpcoming();
    const html = upSoFarHtml(todayDate(), Date.now()) + document.getElementById('upcoming-wrap').innerHTML;
    return !html.includes('<img src=x') && !html.includes('<b>x</b>');
  });
  check('nothing in a project\'s name can inject markup', safe);
  check('the app retries the project changes a v138 copy turned away', await page.evaluate(() =>
    ['add_time_project', 'edit_time_project', 'delete_time_project', 'set_entry_project'].every(op => INBOX_V104_OPS.includes(op))
    && INBOX_RANK.add_time_project < INBOX_RANK.delete_time_project));
  check('no page errors', errors.length === 0, errors.join(' | '));
  console.log(`${pass} passed, ${fail} failed`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
