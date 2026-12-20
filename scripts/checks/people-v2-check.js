// v129 People v2 (Jase, Nov 22: "for people, I want to make it more sohisticated and organized with how people are
// related to me", "people should also include importance or role in my life"; Dec 4: "let's split up people now
// into different groups"). Groups with his own circles inside, importance, role, relationship, how they met,
// birthday, links; the People room by group, by importance or longest since; the Hub can set all of it.
// Run: node scripts/checks/people-v2-check.js http://127.0.0.1:8790/index.html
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
  await page.clock.install({ time: new Date('2026-12-04T11:00:00') });
  await page.goto(APP);
  await page.waitForFunction(() => typeof state === 'object' && typeof openPeopleView === 'function');
  await page.evaluate(() => document.querySelectorAll('.modal.open').forEach(m => m.classList.remove('open')));
  check('the app is v129 or later', await page.evaluate(() => Number(APP_VERSION.slice(1)) >= 129));

  await page.evaluate(() => {
    state.people = [
      { id: 'p-sam', name: 'Sam', about: '', createdAt: '2026-11-01' },
      { id: 'p-jake', name: 'Jake', about: 'lives across the hall', createdAt: '2026-11-01' },
      { id: 'p-mom', name: 'Mom', about: '', createdAt: '2026-11-01' },
      { id: 'p-v', name: 'Vincent', about: '', createdAt: '2026-11-01' },
      { id: 'p-new', name: 'Riley', about: '', createdAt: '2026-11-01' }
    ];
    state.contacts = [{ id: 'c1', personId: 'p-sam', date: '2026-12-01', note: '', recap: '', at: '2026-12-01T12:00:00Z' }];
    saveState();
  });
  const apply = (row) => page.evaluate(row => applyInboxRow(Object.assign({ created_at: new Date().toISOString(), source: 'people' }, row)), row);
  const person = id => page.evaluate(id => JSON.parse(JSON.stringify(findPerson(id))), id);

  // From the Hub
  let r = await apply({ op_id: 'p-sarah', op: 'add_person', payload: { name: 'Sarah', about: 'CS junior', group: 'friends', circles: ['UNG', 'Nighthawks'],
    relationship: 'classmate', role: 'study buddy', importance: 'inner', met: 'Nighthawks event, Sept', birthday: '12-05', links: [{ to: 'p-jake', as: 'sister' }] } });
  let s = await person('p-sarah');
  check('the Hub can add someone with a group, circles, relationship, role, importance, how they met, birthday and a link',
    r.status === 'applied' && s.group === 'friends' && JSON.stringify(s.circles) === '["UNG","Nighthawks"]' && s.importance === 'inner'
    && s.relationship === 'classmate' && s.role === 'study buddy' && s.met === 'Nighthawks event, Sept' && s.birthday === '12-05'
    && JSON.stringify(s.links) === '[{"to":"p-jake","as":"sister"}]', JSON.stringify([r, s]));
  const bad = [];
  for (const [id, pay] of [['b1', { group: 'gym' }], ['b2', { importance: 'vip' }], ['b3', { birthday: '02-30' }], ['b4', { birthday: '2030-01-01' }],
    ['b5', { circles: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] }], ['b6', { circles: ['x'.repeat(31)] }], ['b7', { circles: 'UNG' }],
    ['b8', { links: [{ to: 'nobody', as: 'friend' }] }], ['b9', { links: [{ to: 'p-sam', as: 'x'.repeat(41) }] }], ['b10', { relationship: 'x'.repeat(61) }]]) {
    const x = await apply({ op_id: id, op: 'add_person', payload: Object.assign({ name: 'Bad ' + id }, pay) });
    if (x.status !== 'rejected') bad.push(id);
  }
  check('a group or importance that isn\'t one of his, a date that doesn\'t exist or hasn\'t happened, too many or too long circles, or a link to no one is turned away', bad.length === 0, bad.join(','));
  r = await apply({ op_id: 'e1', op: 'edit_person', payload: { person_id: 'p-jake', name: 'Jake', set: { group: 'friends', circles: ['Gym', 'UNG'], relationship: 'roommate', importance: 'close', birthday: '2004-03-09' } } });
  s = await person('p-jake');
  check('the Hub can set them on someone already there', r.status === 'applied' && s.group === 'friends' && s.importance === 'close' && s.relationship === 'roommate' && s.birthday === '2004-03-09' && s.about === 'lives across the hall', JSON.stringify(s));
  r = await apply({ op_id: 'e2', op: 'edit_person', payload: { person_id: 'p-jake', name: 'Jake', set: { group: 'friends', importance: 'close' } } });
  check('setting what\'s already there changes nothing', r.status === 'applied' && /already so/.test(r.note || ''), JSON.stringify(r));
  r = await apply({ op_id: 'e3', op: 'edit_person', payload: { person_id: 'p-jake', name: 'Jake', set: { links: [{ to: 'p-jake', as: 'self' }] } } });
  check('no one links to themselves', r.status === 'rejected', JSON.stringify(r));
  r = await apply({ op_id: 'e4', op: 'edit_person', payload: { person_id: 'p-jake', name: 'Jake', set: { secret: 1 } } });
  check('fields that aren\'t People fields are turned away', r.status === 'rejected', JSON.stringify(r));
  await apply({ op_id: 'e5', op: 'edit_person', payload: { person_id: 'p-mom', name: 'Mom', set: { group: 'family', relationship: 'mom', importance: 'inner' } } });
  await apply({ op_id: 'e6', op: 'edit_person', payload: { person_id: 'p-v', name: 'Vincent', set: { group: 'work', circles: ['RecoverIQ'], role: 'business partner', importance: 'close' } } });
  await apply({ op_id: 'e7', op: 'edit_person', payload: { person_id: 'p-sam', name: 'Sam', set: { group: 'friends', importance: 'regular' } } });
  r = await apply({ op_id: 'e8', op: 'edit_person', payload: { person_id: 'p-v', name: 'Vincent', set: { circles: [], role: '' } } });
  s = await person('p-v');
  check('Undo can clear them again (empty text, empty list)', r.status === 'applied' && s.role === '' && Array.isArray(s.circles) && s.circles.length === 0, JSON.stringify(s));
  await apply({ op_id: 'e9', op: 'edit_person', payload: { person_id: 'p-v', name: 'Vincent', set: { circles: ['RecoverIQ'], role: 'business partner' } } });

  // The People room (v142: By group became Folders, with his groups inside groups; people-groups-check.js has the rest)
  await page.evaluate(() => { localStorage.removeItem(PEOPLE_VIEW_KEY); peopleFolder = ''; peopleQuery = ''; switchTab('today'); openPeopleView(); });
  const room = () => page.evaluate(() => {
    const body = document.getElementById('people-body');
    return { secs: [...body.querySelectorAll('.people-sec')].map(sec => ({ title: sec.querySelector('.people-sec-title').firstChild.textContent,
      loose: [...sec.querySelectorAll('.people-row-name')].map(n => n.textContent) })),
      tiles: [...body.querySelectorAll('.people-tile-name')].map(n => n.textContent),
      flat: [...body.querySelectorAll('#people-view-body > .people-list .people-row-name')].map(n => n.textContent),
      on: (body.querySelector('.people-view-btn.on') || {}).textContent, text: body.textContent,
      who: [...body.querySelectorAll('.people-row')].filter(x => x.querySelector('.people-row-name').textContent === 'Jake').map(x => (x.querySelector('.people-row-who') || {}).textContent)[0] };
  });
  let v = await room();
  check('People opens in Folders (v142): Family, Friends, Work as groups, Riley not in one yet', v.on === 'Folders' && JSON.stringify(v.tiles) === '["Family","Friends","Work"]'
    && JSON.stringify(v.flat) === '["Riley"]', JSON.stringify(v));
  await page.click('.people-tile >> text=Friends');
  v = await room();
  check('his circles are groups inside the group (v142), with whoever is right in it', JSON.stringify(v.tiles) === '["Gym","Nighthawks","UNG"]' && JSON.stringify(v.flat) === '["Sam"]', JSON.stringify(v));
  await page.click('.people-tile >> text=UNG');
  v = await room();
  check('someone in two circles shows in both; a row says who they are to him', JSON.stringify(v.flat) === '["Sarah","Jake"]' && v.who === 'roommate', JSON.stringify(v));
  check('no overdue, scores or red states on people', !/overdue|score|streak/i.test(v.text));
  await page.click('.people-view-btn[data-view="importance"]');
  v = await room();
  check('by importance: Inner circle, Close, Regular, then Not set',
    JSON.stringify(v.secs.map(x => [x.title, x.loose])) === '[["Inner circle",["Mom","Sarah"]],["Close",["Jake","Vincent"]],["Regular",["Sam"]],["Not set",["Riley"]]]', JSON.stringify(v.secs.map(x => [x.title, x.loose])));
  await page.click('.people-view-btn[data-view="since"]');
  v = await room();
  check('longest since is still there, as before', v.on === 'Longest since' && v.flat[v.flat.length - 1] === 'Sam' && v.secs.length === 0, JSON.stringify(v.flat));
  await page.evaluate(() => { closePeople(); openPeopleView(); });
  check('it remembers the view he picked', (await room()).on === 'Longest since');

  // A person's page
  await page.evaluate(() => { peopleSelectedId = 'p-sarah'; peopleView = 'detail'; renderPeople(); });
  const detail = () => page.evaluate(() => [...document.querySelectorAll('.people-prof-row')].map(r => [r.children[0].textContent, r.children[1].textContent]));
  let d = await detail();
  const dm = Object.fromEntries(d);
  check('their page shows their groups (v142: as paths), relationship, role, importance, how they met and birthday',
    dm['Groups'] === 'Friends › UNG Friends › Nighthawks' && dm['Relationship'] === 'classmate' && dm['Role'] === 'study buddy' && dm['Importance'] === 'Inner circle'
    && dm['How you met'] === 'Nighthawks event, Sept' && /December 5|5 December/.test(dm['Birthday']), JSON.stringify(d));
  check('a link shows on her page ("Jake\'s sister")', dm['Linked'] === "Jake's sister", dm['Linked']);
  await page.evaluate(() => { peopleSelectedId = 'p-jake'; renderPeople(); });
  d = Object.fromEntries(await detail());
  check('and on his ("Sarah (sister)")', d['Linked'] === 'Sarah (sister)' && /March 9|9 March/.test(d['Birthday']) && /2004/.test(d['Birthday']), JSON.stringify(d));
  await page.click('.people-link >> text=Sarah (sister)');
  check('tapping a link opens that person', await page.evaluate(() => peopleSelectedId === 'p-sarah'));

  // The sheet edits all of it (v142: groups instead of Group and Circles)
  await page.evaluate(() => openPersonSheet('p-sam'));
  await page.click('[data-grp-rm="0"]');
  await page.fill('#person-group-new', 'School');
  await page.click('[data-grp-new]');
  await page.selectOption('#person-importance', 'close');
  await page.fill('#person-relationship', 'classmate');
  await page.fill('#person-met', 'Calc I, first day');
  await page.selectOption('#person-bmonth', '02');
  await page.selectOption('#person-bday', '30');
  await page.click('[data-person="save"]');
  const err = await page.evaluate(() => { const e = document.getElementById('person-err'); return e && !e.hidden && e.textContent; });
  s = await person('p-sam');
  check('a birthday that doesn\'t exist (Feb 30) says so and saves nothing', /real date/.test(err || '') && JSON.stringify(s.groups) === '["pg-friends"]', `${err} ${JSON.stringify(s.groups)}`);
  await page.selectOption('#person-bday', '28');
  await page.fill('#person-byear', '2005');
  await page.fill('#person-link-as', 'cousin');
  await page.selectOption('#person-link-to', 'p-v');
  await page.click('[data-link-add]');
  await page.click('[data-person="save"]');
  s = await person('p-sam');
  check('the sheet saves groups, importance, relationship, how they met, birthday and a new link',
    s.groups.length === 1 && await page.evaluate(id => peopleGroupPathText(id), s.groups[0]) === 'School' && s.importance === 'close' && s.relationship === 'classmate'
    && s.met === 'Calc I, first day' && s.birthday === '2005-02-28' && JSON.stringify(s.links) === '[{"to":"p-v","as":"cousin"}]', JSON.stringify(s));
  await page.evaluate(() => openPersonSheet('p-sam'));
  await page.click('[data-link-rm="0"]');
  await page.click('[data-grp-rm="0"]');
  await page.click('[data-person="save"]');
  s = await person('p-sam');
  check('and takes a link or a group off again', JSON.stringify(s.links) === '[]' && JSON.stringify(s.groups) === '[]' && s.importance === 'close', JSON.stringify(s));
  await page.evaluate(() => openPersonSheet(null));
  await page.fill('#person-name', 'Dana');
  await page.selectOption('#person-group-add', 'pg-work');
  await page.click('[data-grp-add]');
  await page.fill('#person-role', 'mentor');
  await page.click('[data-person="save"]');
  s = await page.evaluate(() => JSON.parse(JSON.stringify(peopleList().find(p => p.name === 'Dana'))));
  check('someone new can start with a group and a role', s && JSON.stringify(s.groups) === '["pg-work"]' && s.role === 'mentor', JSON.stringify(s));

  // Birthdays on the morning card
  const html = await page.evaluate(() => iGetToCardHtml({ line: 'x', items: [{ when: '9am', what: 'Calc' }], birthdays: ["Sarah's birthday", "<b>Mom</b>'s birthday (turns 50)", 'three', 'four'] }));
  check('the morning card shows today\'s birthdays first (up to 3, as text)', html.startsWith('<div class="iget-bdays">') && (html.match(/<div>/g) || []).length >= 3 && html.includes('&lt;b&gt;Mom') && !html.includes('four'), html.slice(0, 200));
  check('his People merge across devices like before', await page.evaluate(() => MERGE_COLLECTIONS.some(c => c.key === 'people')));
  check('no page errors', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
