// v142 (Dec 19). Jase: "change the group system in Friends to where you can have nested groups. You can have groups
// inside of groups", "they're kind of like stacked vertically on top of each other, and after a very long time it's
// going to get very like large and wide, which I do not want", and the day grade: "was it a good day or a bad day,
// or like how did I do versus like how I wanted to do ... put that in like stats or something where it's very easy
// to find ... I read it whenever I first wake up". His picks: Folders, Orbit and a Family tree; Good / Mixed / Off on
// the morning card; an optional "What do you want tomorrow to look like?" line in the journal.
// Run: node scripts/checks/people-groups-check.js http://127.0.0.1:8790/index.html
const { chromium } = require('playwright');
const APP = process.argv[2] || 'http://127.0.0.1:8790/index.html';
let pass = 0, fail = 0;
const check = (name, ok, extra) => { if (ok) { pass++; console.log('PASS ' + name); } else { fail++; console.log('FAIL ' + name + (extra ? ' :: ' + extra : '')); } };

(async () => {
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('dialog', d => d.accept());
  await page.clock.install({ time: new Date('2026-12-19T11:00:00') });
  await page.goto(APP);
  const ready = () => page.waitForFunction(() => typeof state === 'object' && typeof openPeopleView === 'function');
  await ready();
  const closeModals = () => page.evaluate(() => document.querySelectorAll('.modal.open').forEach(m => m.classList.remove('open')));
  await closeModals();
  check('the app is v142 or later', await page.evaluate(() => Number(APP_VERSION.slice(1)) >= 142));

  // ---- his v129 groups and circles move over on their own ----
  await page.evaluate(() => {
    state.people = [
      { id: 'p-sarah', name: 'Sarah', about: '', group: 'friends', circles: ['UNG', 'Nighthawks'], relationship: 'classmate', importance: 'inner', createdAt: '2026-11-01' },
      { id: 'p-jake', name: 'Jake', about: '', group: 'friends', circles: ['UNG'], relationship: 'roommate', importance: 'close', createdAt: '2026-11-01' },
      { id: 'p-sam', name: 'Sam', about: '', group: 'friends', importance: 'regular', createdAt: '2026-11-01' },
      { id: 'p-mom', name: 'Mom', about: '', group: 'family', relationship: 'mom', importance: 'inner', createdAt: '2026-11-01' },
      { id: 'p-dad', name: 'Dad', about: '', group: 'family', relationship: 'dad', createdAt: '2026-11-01' },
      { id: 'p-papa', name: 'Papa', about: '', group: 'family', relationship: 'papa', createdAt: '2026-11-01' },
      { id: 'p-ella', name: 'Ella', about: '', group: 'family', relationship: 'sister', createdAt: '2026-11-01' },
      { id: 'p-kim', name: 'Aunt Kim', about: '', group: 'family', relationship: "Mom's sister", createdAt: '2026-11-01' },
      { id: 'p-joe', name: 'Uncle Joe', about: '', group: 'family', relationship: "Dad's brother", createdAt: '2026-11-01' },
      { id: 'p-ty', name: 'Ty', about: '', group: 'family', relationship: "Aunt Kim's son", createdAt: '2026-11-01' },
      { id: 'p-cuz', name: 'Cuz', about: '', group: 'family', createdAt: '2026-11-01' },
      { id: 'p-bea', name: 'Aunt Bea', about: '', group: 'family', relationship: 'aunt', createdAt: '2026-11-01' },
      { id: 'p-v', name: 'Vincent', about: '', group: 'work', circles: ['RecoverIQ'], importance: 'close', createdAt: '2026-11-01' },
      { id: 'p-riley', name: 'Riley', about: '', createdAt: '2026-11-01' }
    ];
    state.contacts = [{ id: 'c1', personId: 'p-sam', date: '2026-12-10', note: '', recap: '', at: '2026-12-10T12:00:00Z' }];
    delete state.peopleGroups;
    saveState();
  });
  await page.reload(); await ready(); await closeModals();
  const groups = () => page.evaluate(() => peopleGroupsLive().map(g => [g.id, g.label, g.parent]).sort());
  const person = id => page.evaluate(id => JSON.parse(JSON.stringify(findPerson(id))), id);
  let g = await groups();
  check('the old groups become groups and the circles become groups inside them, with ids from their names',
    JSON.stringify(g) === JSON.stringify([['pg-family', 'Family', ''], ['pg-friends', 'Friends', ''], ['pg-friends--nighthawks', 'Nighthawks', 'pg-friends'],
      ['pg-friends--ung', 'UNG', 'pg-friends'], ['pg-work', 'Work', ''], ['pg-work--recoveriq', 'RecoverIQ', 'pg-work']]), JSON.stringify(g));
  let s = await person('p-sarah');
  check('someone in two circles is in both groups; someone with a group and no circles is in the group',
    JSON.stringify(s.groups) === '["pg-friends--ung","pg-friends--nighthawks"]' && JSON.stringify((await person('p-sam')).groups) === '["pg-friends"]'
    && JSON.stringify((await person('p-riley')).groups) === '[]', JSON.stringify(s.groups));
  check('the old group and circles fields stay where they are', s.group === 'friends' && JSON.stringify(s.circles) === '["UNG","Nighthawks"]');
  await page.reload(); await ready(); await closeModals();
  check('loading again changes nothing', JSON.stringify(await groups()) === JSON.stringify(g));
  const moved = await page.evaluate(() => {
    const t = JSON.parse(JSON.stringify(state));
    t.people.push({ id: 'p-new', name: 'New', group: 'work', circles: ['RecoverIQ'] });
    t.meta.tombstones['peopleGroups:pg-work--recoveriq'] = new Date().toISOString();
    t.peopleGroups = t.peopleGroups.filter(x => x.id !== 'pg-work--recoveriq');
    return { ids: peopleOldGroupIds(t, 'work', ['RecoverIQ']), back: t.peopleGroups.some(x => x.id === 'pg-work--recoveriq') };
  });
  check('a group he removed is never made again by the move-over', !moved.back && JSON.stringify(moved.ids) === '["pg-work"]', JSON.stringify(moved));

  // ---- from the Hub ----
  const apply = row => page.evaluate(row => applyInboxRow(Object.assign({ created_at: new Date().toISOString(), source: 'people' }, row)), row);
  let r = await apply({ op_id: 'o1', op: 'add_people_group', payload: { parent_id: 'pg-friends--ung', groups: [{ id: 'g-lambda', label: 'Lambda Chi' }, { id: 'g-pledge', label: 'Pledge class' }] } });
  g = await groups();
  check('one add makes a whole chain of groups, each inside the last', r.status === 'applied'
    && g.some(x => x[0] === 'g-lambda' && x[2] === 'pg-friends--ung') && g.some(x => x[0] === 'g-pledge' && x[2] === 'g-lambda'), JSON.stringify([r, g]));
  check('the path reads top down', await page.evaluate(() => peopleGroupPathText('g-pledge')) === 'Friends › UNG › Lambda Chi › Pledge class');
  r = await apply({ op_id: 'o2', op: 'add_people_group', payload: { parent_id: 'pg-friends--ung', groups: [{ id: 'g-lambda', label: 'Lambda Chi' }, { id: 'g-exec', label: 'Exec' }] } });
  check('a chain that starts with a group already there goes on inside it', r.status === 'applied' && (await groups()).some(x => x[0] === 'g-exec' && x[2] === 'g-lambda'), JSON.stringify(r));
  const bad = [];
  for (const [id, pay] of [['b1', { groups: [{ id: 'gx', label: 'lambda chi' }], parent_id: 'pg-friends--ung' }], ['b2', { groups: [{ id: 'gy', label: 'X' }], parent_id: 'nope' }],
    ['b3', { groups: [{ id: 'gz', label: 'x'.repeat(31) }] }], ['b4', { groups: [] }], ['b5', { groups: [{ label: 'No id' }] }]]) {
    if ((await apply({ op_id: id, op: 'add_people_group', payload: pay })).status !== 'rejected') bad.push(id);
  }
  check('a name already there (any case), a parent that isn\'t there, a name over 30, or an empty chain is turned away', bad.length === 0, bad.join(','));
  r = await apply({ op_id: 'e1', op: 'edit_person', payload: { person_id: 'p-jake', name: 'Jake', set: { groups: ['pg-friends--ung', 'g-lambda'] } } });
  check('the Hub can put someone in groups at any depth', r.status === 'applied' && JSON.stringify((await person('p-jake')).groups) === '["pg-friends--ung","g-lambda"]', JSON.stringify(r));
  r = await apply({ op_id: 'e2', op: 'edit_person', payload: { person_id: 'p-jake', name: 'Jake', set: { groups: ['ghost'] } } });
  check('a group that isn\'t there is turned away', r.status === 'rejected', JSON.stringify(r));
  r = await apply({ op_id: 'e3', op: 'edit_person', payload: { person_id: 'p-riley', name: 'Riley', set: { group: 'school', circles: ['Calc I'] } } });
  s = await person('p-riley');
  check('a group and circles from an older PC still land, as School › Calc I', r.status === 'applied' && JSON.stringify(s.groups) === '["pg-school--calc-i"]'
    && await page.evaluate(() => peopleGroupPathText('pg-school--calc-i')) === 'School › Calc I', JSON.stringify(s.groups));
  r = await apply({ op_id: 'e4', op: 'edit_person', payload: { person_id: 'p-jake', name: 'Jake', set: { circles: ['Gym'] } } });
  check('and they add to his groups, never taking anyone out', JSON.stringify((await person('p-jake')).groups) === '["pg-friends--ung","g-lambda","pg-friends--gym"]', JSON.stringify((await person('p-jake')).groups));
  r = await apply({ op_id: 'm1', op: 'edit_people_group', payload: { group_id: 'pg-friends--nighthawks', set: { parent_id: 'pg-friends--ung', label: 'Nighthawks Ent.' } } });
  check('the Hub can rename and move a group', r.status === 'applied' && await page.evaluate(() => peopleGroupPathText('pg-friends--nighthawks')) === 'Friends › UNG › Nighthawks Ent.', JSON.stringify(r));
  r = await apply({ op_id: 'm2', op: 'edit_people_group', payload: { group_id: 'pg-friends--ung', set: { parent_id: 'g-pledge' } } });
  check('a group can\'t go inside itself', r.status === 'rejected' && /inside itself/.test(r.note), JSON.stringify(r));
  r = await apply({ op_id: 'd1', op: 'delete_people_group', payload: { group_ids: ['g-pledge', 'g-exec', 'g-lambda'] } });
  g = await groups();
  check('Undo removes a chain deepest first, keeping a group someone is still in', r.status === 'applied' && !g.some(x => x[0] === 'g-pledge' || x[0] === 'g-exec')
    && g.some(x => x[0] === 'g-lambda') && /1 kept/.test(r.note || ''), JSON.stringify(r));
  check('Folders are ordered: groups go in before the people put in them, and out after',
    await page.evaluate(() => INBOX_RANK.add_people_group < INBOX_RANK.add_person && INBOX_RANK.delete_people_group > INBOX_RANK.delete_person));

  // ---- Folders ----
  await page.evaluate(() => { localStorage.removeItem(PEOPLE_VIEW_KEY); peopleFolder = ''; peopleQuery = ''; switchTab('today'); openPeopleView(); });
  const view = () => page.evaluate(() => {
    const b = document.getElementById('people-body');
    return { on: (b.querySelector('.people-view-btn.on') || {}).textContent,
      crumbs: [...b.querySelectorAll('.people-crumb')].map(x => x.textContent),
      tiles: [...b.querySelectorAll('.people-tile')].map(t => [t.querySelector('.people-tile-name').textContent, t.querySelector('.people-tile-n').textContent]),
      rows: [...b.querySelectorAll('.people-row-name')].map(x => x.textContent), text: b.textContent,
      tall: b.querySelectorAll('.people-row').length ? Math.max(...[...b.querySelectorAll('.people-row')].map(x => x.getBoundingClientRect().height)) : 0 };
  });
  let v = await view();
  check('People opens in Folders: his top groups as tiles, with how many are in each (inside groups too)', v.on === 'Folders'
    && JSON.stringify(v.tiles.map(x => x[0])) === '["Family","Friends","School","Work"]' && v.tiles[0][1] === '9 people' && v.tiles[1][1] === '3 people · 2 groups' && v.tiles[2][1] === '1 person · 1 group', JSON.stringify(v.tiles));
  check('no one is left out at the top: no groups yet means "Not in a group"', !v.rows.length || /Not in a group/.test(v.text), JSON.stringify(v.rows));
  await page.click('.people-tile >> text=Friends');
  v = await view();
  check('tapping a group opens it: a way back, its groups, then the people right in it', JSON.stringify(v.crumbs) === '["People","Friends"]'
    && JSON.stringify(v.tiles.map(x => x[0])) === '["Gym","UNG"]' && JSON.stringify(v.rows) === '["Sam"]', JSON.stringify(v));
  await page.click('.people-tile >> text=UNG');
  v = await view();
  check('and goes as deep as he has groups', JSON.stringify(v.crumbs) === '["People","Friends","UNG"]' && JSON.stringify(v.tiles.map(x => x[0])) === '["Lambda Chi","Nighthawks Ent."]'
    && JSON.stringify(v.rows) === '["Sarah","Jake"]', JSON.stringify(v));
  check('a person is one line now (not a tall card)', v.tall > 0 && v.tall < 70, String(v.tall));
  check('no overdue, scores or red states on people', !/overdue|score|streak/i.test(v.text));
  await page.click('.people-crumb >> text=People');
  check('the way back goes to the top', (await view()).crumbs.length === 0);
  await page.fill('#people-search', 'ja');
  v = await view();
  check('search finds people anywhere, with where they are', JSON.stringify(v.rows) === '["Jake"]' && /Friends › UNG; Friends › UNG › Lambda Chi/.test(v.text), JSON.stringify(v));
  check('typing doesn\'t lose the box', await page.evaluate(() => document.activeElement && document.activeElement.id === 'people-search'));
  await page.fill('#people-search', '');

  // ---- the group tools ----
  await page.evaluate(() => { peopleFolder = 'pg-friends'; renderPeople(); });
  await page.click('[data-pact="group-add"]');
  await page.fill('#pgroup-name', 'gym');
  await page.click('[data-pgroup="save"]');
  check('a second group with the same name in the same place says so', await page.evaluate(() => !document.getElementById('pgroup-err').hidden && /already/.test(document.getElementById('pgroup-err').textContent)));
  await page.fill('#pgroup-name', 'Church');
  await page.click('[data-pgroup="save"]');
  check('+ Group makes a group inside the one he\'s in', await page.evaluate(() => peopleGroupKids('pg-friends').some(g => g.label === 'Church')));
  await page.evaluate(() => { peopleFolder = 'pg-friends--gym'; renderPeople(); });
  await page.click('[data-pact="group-rename"]');
  await page.fill('#pgroup-name', 'Gym crew');
  await page.click('[data-pgroup="save"]');
  check('Rename', await page.evaluate(() => findPeopleGroup('pg-friends--gym').label === 'Gym crew'));
  await page.click('[data-pact="group-move"]');
  const opts = await page.evaluate(() => [...document.querySelectorAll('#pgroup-parent option')].map(o => o.textContent));
  check('Move offers every group but itself and the ones inside it', opts[0].startsWith('The top') && !opts.includes('Friends › Gym crew') && opts.includes('Friends › UNG'), JSON.stringify(opts));
  await page.selectOption('#pgroup-parent', 'pg-friends--ung');
  await page.click('[data-pgroup="save"]');
  check('and moves it', await page.evaluate(() => peopleGroupPathText('pg-friends--gym')) === 'Friends › UNG › Gym crew');
  await page.evaluate(() => { peopleFolder = 'pg-friends--ung'; renderPeople(); });
  await page.click('[data-pact="group-delete"]');
  g = await groups();
  check('Delete never deletes anyone: the people and groups in it move up a level',
    !g.some(x => x[0] === 'pg-friends--ung') && g.find(x => x[0] === 'g-lambda')[2] === 'pg-friends' && g.find(x => x[0] === 'pg-friends--gym')[2] === 'pg-friends'
    && JSON.stringify((await person('p-sarah')).groups) === '["pg-friends","pg-friends--nighthawks"]' && await page.evaluate(() => peopleFolder === 'pg-friends'), JSON.stringify([g, await person('p-sarah')]));

  // ---- Orbit ----
  await page.click('.people-view-btn[data-view="orbit"]');
  const orbit = () => page.evaluate(() => ({ groups: [...document.querySelectorAll('.orbit-group')].map(x => x.getAttribute('aria-label')),
    people: [...document.querySelectorAll('.orbit-person')].map(x => x.getAttribute('aria-label')), mid: (document.querySelector('.orbit-mname') || {}).textContent }));
  let o = await orbit();
  check('Orbit: you in the middle, his top groups as bubbles with how many', o.mid === 'You' && o.groups.length === 4 && o.groups.includes('Friends, 3 people') && o.groups.includes('School, 1 person'), JSON.stringify(o));
  await page.click('.orbit-group[aria-label^="Friends"]');
  o = await orbit();
  check('tapping a bubble puts that group in the middle, with its groups around it and its people on rings', o.mid === 'Friends'
    && o.groups.some(x => /^Lambda Chi/.test(x)) && JSON.stringify(o.people) === '["Sarah","Jake","Sam"]', JSON.stringify(o));
  const ringOf = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.orbit-person')].map(x => {
    const c = x.querySelector('circle'); return [x.getAttribute('aria-label'), Math.round(Math.hypot(c.cx.baseVal.value - 180, c.cy.baseVal.value - 180))];
  })));
  check('closer people sit on the inner ring', ringOf.Sarah === 62 && ringOf.Jake === 62 && ringOf.Sam === 166, JSON.stringify(ringOf));
  await page.click('.orbit-person[aria-label="Sam"]');
  check('tapping a person opens them', await page.evaluate(() => peopleView === 'detail' && peopleSelectedId === 'p-sam'));
  const prof = await page.evaluate(() => [...document.querySelectorAll('.people-prof-row')].map(r => [r.children[0].textContent, r.children[1].textContent]));
  check('their page lists their groups as paths', Object.fromEntries(prof).Groups === 'Friends', JSON.stringify(prof));
  await page.evaluate(() => { peopleSelectedId = 'p-jake'; renderPeople(); });
  await page.click('.people-link >> text=Friends › Lambda Chi');
  check('tapping a group on their page opens it in Folders', await page.evaluate(() => peopleView === 'list' && peopleViewMode() === 'folders' && peopleFolder === 'g-lambda'));

  // ---- Family as a tree ----
  await page.evaluate(() => { peopleFolder = 'pg-family'; localStorage.removeItem(PEOPLE_FAMILY_KEY); renderPeople(); });
  const tree = await page.evaluate(() => [...document.querySelectorAll('.ftree-row')].map(r => [r.querySelector('.ftree-label').textContent,
    [...r.querySelectorAll('.ftree-name')].map(n => n.textContent)]));
  check('Family shows as a tree by generation, Mom\'s side left and Dad\'s right, you with your sister and cousins', JSON.stringify(tree) === JSON.stringify([
    ['Grandparents', ['Papa']], ['Parents, aunts and uncles', ['Aunt Kim', 'Mom', 'Aunt Bea', 'Dad', 'Uncle Joe']], ['You, siblings and cousins', ['You', 'Ella', 'Ty']]]), JSON.stringify(tree));
  check('someone with no relationship it can read waits under Not placed yet', await page.evaluate(() => /Not placed yet/.test(document.querySelector('.ftree-loose').textContent)
    && [...document.querySelectorAll('.ftree-loose .ftree-name')].map(n => n.textContent).join() === 'Cuz'));
  await page.click('.people-view-btn[data-view="list"]');
  check('List shows Family like any other group', (await view()).rows.length === 9);
  await page.click('.people-view-btn[data-view="tree"]');

  // ---- the person sheet ----
  await page.evaluate(() => { peopleFolder = 'g-lambda'; renderPeople(); });
  await page.click('[data-pact="add-person"]');
  check('+ Add person inside a group starts them in it', await page.evaluate(() => /Lambda Chi/.test(document.getElementById('person-groups').textContent)));
  await page.fill('#person-name', 'Marcus');
  await page.selectOption('#person-group-add', 'pg-work');
  await page.click('[data-grp-add]');
  await page.fill('#person-group-new', 'Intramurals');
  await page.selectOption('#person-group-new-parent', 'pg-friends');
  await page.click('[data-grp-new]');
  await page.click('[data-grp-rm="1"]');
  await page.click('[data-person="save"]');
  s = await page.evaluate(() => JSON.parse(JSON.stringify(peopleList().find(p => p.name === 'Marcus'))));
  check('the sheet adds groups, makes a new one inside another, and takes one off', s && s.groups.length === 2 && s.groups[0] === 'g-lambda'
    && await page.evaluate(id => peopleGroupPathText(id), s.groups[1]) === 'Friends › Intramurals', JSON.stringify(s));

  // ---- the day grade ----
  r = await apply({ op_id: 'dg1', op: 'set_day_grade', source: 'tracker', payload: { date: '2026-12-18', verdict: 'mixed', lines: ['Study went to plan: calc review at 3 and the BSI block.', 'Gym and the Roblox hour didn\'t happen; phone ran 2h over.'] } });
  check('the tracker bot\'s grade lands for yesterday', r.status === 'applied' && await page.evaluate(() => dayGradeFor('2026-12-18').verdict === 'mixed'), JSON.stringify(r));
  const gbad = [];
  for (const [id, pay] of [['x1', { date: '2026-12-20', verdict: 'good', lines: ['a'] }], ['x2', { date: '2026-12-17', verdict: 'great', lines: ['a'] }],
    ['x3', { date: '2026-12-17', verdict: 'good', lines: [] }], ['x4', { date: '2026-12-17', verdict: 'good', lines: ['a', 'b', 'c', 'd'] }], ['x5', { date: '2026-12-17', verdict: 'good', lines: ['x'.repeat(201)] }]]) {
    if ((await apply({ op_id: id, op: 'set_day_grade', payload: pay })).status !== 'rejected') gbad.push(id);
  }
  check('a day that hasn\'t happened, a word that isn\'t Good/Mixed/Off, no lines, 4 lines or a long line is turned away', gbad.length === 0, gbad.join(','));
  await apply({ op_id: 'dg0', op: 'set_day_grade', payload: { date: '2026-12-17', verdict: 'good', lines: ['Hit everything you wrote down last night.'] } });
  await apply({ op_id: 'dg2', op: 'set_day_grade', payload: { date: '2026-12-16', verdict: 'off', lines: ['Nothing planned got done.'] } });
  r = await apply({ op_id: 'dg3', op: 'set_day_grade', payload: { date: '2026-12-16', verdict: 'mixed', lines: ['Half of it got done.'] } });
  check('a new grade for a day replaces the old one', r.status === 'applied' && await page.evaluate(() => dayGradesLive().filter(g => g.date === '2026-12-16').length === 1 && dayGradeFor('2026-12-16').verdict === 'mixed'));
  await page.evaluate(() => { closePeople(); showIGetTo(true, true); });
  await page.waitForSelector('#iget-modal.open');
  const card = await page.evaluate(() => { const l = document.getElementById('iget-list'); const f = l.firstElementChild; return { first: f && f.className, text: f && f.textContent }; });
  check('the morning card opens with yesterday\'s grade, first thing', /dg-card dg-mixed/.test(card.first || '') && /Mixed day/.test(card.text) && /Study went to plan/.test(card.text), JSON.stringify(card));
  await page.evaluate(() => { hideIGetTo(); switchTab('history'); });
  await closeModals();
  check('Stats has Day grades as the first doorway', await page.evaluate(() => document.querySelector('.doorway-card').dataset.doorway === 'days'));
  await page.click('.doorway-card[data-doorway="days"]');
  const days = await page.evaluate(() => ({ dots: [...document.querySelectorAll('#daysstats-body .dg-dot.dg-good, #daysstats-body .dg-dot.dg-mixed, #daysstats-body .dg-dot.dg-off')].length,
    counts: [...document.querySelectorAll('#daysstats-body .dg-tile')].map(t => t.querySelector('.jd-tile-count').textContent + ' ' + t.querySelector('.jd-tile-label').textContent),
    list: [...document.querySelectorAll('#daysstats-body .dg-card .dg-when')].map(x => x.textContent) }));
  check('Day grades: the last five weeks as dots, this month\'s counts, and every day newest first', days.dots === 3
    && JSON.stringify(days.counts) === '["1 Good day","2 Mixed day","0 Off day"]' && days.list.length === 3 && /18/.test(days.list[0]), JSON.stringify(days));
  r = await apply({ op_id: 'dg4', op: 'delete_day_grade', payload: { date: '2026-12-16' } });
  check('Undo takes a grade off', r.status === 'applied' && await page.evaluate(() => !dayGradeFor('2026-12-16')));
  await page.evaluate(() => closeDaysDoorway());

  // ---- the journal's line for tomorrow ----
  await closeModals();
  await page.evaluate(() => { openCode(); state.code.codeReads.push({ id: 'r1', date: codeNightDate(), at: new Date().toISOString() }); codeView = 'journal'; renderCode(); });
  const hasBox = await page.evaluate(() => !!document.getElementById('code-journal-tomorrow'));
  if (hasBox) {
    await page.fill('#code-journal-text', 'Good day overall.');
    await page.fill('#code-journal-tomorrow', 'Gym at 8, 3 hours on BSI, calc review');
    await page.evaluate(() => saveJournalFromComposer());
  }
  const j = await page.evaluate(() => state.code.journal.find(e => e.date === codeNightDate()) || null);
  check('the journal asks "What do you want tomorrow to look like?" and saves it', hasBox && j && j.tomorrow === 'Gym at 8, 3 hours on BSI, calc review', JSON.stringify(j));
  const j2 = await page.evaluate(() => { const e = state.code.journal.find(x => x.date === codeNightDate()); e.text = ''; e.rating = ''; return true; });
  await page.evaluate(() => { document.getElementById('code-journal-text').value = ''; document.getElementById('code-journal-tomorrow').value = 'Just the line'; saveJournalFromComposer(); });
  check('the line alone is enough to save', j2 && await page.evaluate(() => state.code.journal.find(e => e.date === codeNightDate()).tomorrow === 'Just the line'));

  // ---- two devices ----
  const merged = await page.evaluate(() => {
    const a = JSON.parse(JSON.stringify(state)), b = JSON.parse(JSON.stringify(state));
    a.peopleGroups.push({ id: 'g-a', label: 'From phone', parent: '', createdAt: new Date().toISOString() });
    b.peopleGroups.push({ id: 'g-b', label: 'From laptop', parent: '', createdAt: new Date().toISOString() });
    a.dayGrades.push({ id: 'dg-2026-12-14', date: '2026-12-14', verdict: 'off', lines: ['older side'], createdAt: new Date().toISOString() });
    b.dayGrades.push({ id: 'dg-2026-12-15', date: '2026-12-15', verdict: 'good', lines: ['ok'], createdAt: new Date().toISOString() });
    b.meta.updated_at = new Date(Date.now() + 1000).toISOString();
    const m = mergeStates(a, b, null);
    return { a: m.peopleGroups.some(g => g.id === 'g-a'), b: m.peopleGroups.some(g => g.id === 'g-b'),
      grade: m.dayGrades.some(g => g.id === 'dg-2026-12-15') && m.dayGrades.some(g => g.id === 'dg-2026-12-14') };
  });
  check('groups and grades made on two devices both survive a sync', merged.a && merged.b && merged.grade, JSON.stringify(merged));
  const loop = await page.evaluate(() => {
    const a = state.peopleGroups.find(g => g.id === 'g-a'), b = state.peopleGroups.find(g => g.id === 'g-b');
    if (!a) state.peopleGroups.push({ id: 'g-a', label: 'A', parent: 'g-b', createdAt: nowIso() }); else a.parent = 'g-b';
    if (!b) state.peopleGroups.push({ id: 'g-b', label: 'B', parent: 'g-a', createdAt: nowIso() }); else b.parent = 'g-a';
    state.peopleGroups.push({ id: 'g-c', label: 'C', parent: 'g-a', createdAt: nowIso() });
    return [peopleGroupParent(findPeopleGroup('g-a')), peopleGroupKids('').some(g => g.id === 'g-a') && peopleGroupKids('').some(g => g.id === 'g-b'),
      peopleGroupParent(findPeopleGroup('g-c'))];
  });
  check('two groups moved inside each other on two devices both show at the top, never hidden, and a group inside one stays put',
    loop[0] === '' && loop[1] && loop[2] === 'g-a', JSON.stringify(loop));

  check('no page errors', errors.length === 0, errors.join(' | '));
  console.log(`\n${pass} passed, ${fail} failed`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
