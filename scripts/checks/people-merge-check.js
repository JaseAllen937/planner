// v143 (Dec 20). Jase: "same person good catch" (Connor Darby and Conner Darby), when the Hub could only leave a note.
// The PC merges two entries with ops the app already has (log_contact, delete_contact, edit_person, delete_person);
// its Undo needs restore_person: the other entry back with the SAME id, so its conversations can come back to it.
// Run: node scripts/checks/people-merge-check.js http://127.0.0.1:8790/index.html
const { chromium } = require('playwright');
const APP = process.argv[2] || 'http://127.0.0.1:8790/index.html';
let pass = 0, fail = 0;
const check = (name, ok, extra) => { if (ok) { pass++; console.log('PASS ' + name); } else { fail++; console.log('FAIL ' + name + (extra ? ' :: ' + extra : '')); } };

(async () => {
  const browser = await chromium.launch();
  const page = await (await browser.newContext()).newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.clock.install({ time: new Date('2026-12-20T23:30:00') });
  await page.goto(APP);
  await page.waitForFunction(() => typeof state === 'object' && typeof applyInboxRow === 'function');
  check('the app is v143 or later', await page.evaluate(() => Number(APP_VERSION.slice(1)) >= 143));
  await page.evaluate(() => {
    state.people = [
      { id: 'p-connor', name: 'Connor Darby', about: '', relationship: 'buddy', groups: [], links: [], createdAt: '2026-12-17T00:00:00Z' },
      { id: 'p-conner', name: 'Conner Darby', about: 'Taco Mac with Kai and Hugh', importance: 'close', groups: [], links: [], createdAt: '2026-11-16T00:00:00Z' },
      { id: 'p-kim', name: 'Sarah Kim', about: '', groups: [], links: [{ to: 'p-conner', as: 'friend' }], createdAt: '2026-11-01T00:00:00Z' }];
    state.contacts = [{ id: 'c-old', personId: 'p-conner', date: '2026-11-16', recap: 'Taco Mac with Kai and Hugh', note: '', at: '2026-11-16T12:00:00Z' }];
    state.personNotes = { 'p-conner': { who: 'loud', cares: '', approach: '' } };
    saveState();
  });
  const at = new Date().toISOString();
  const apply = rows => page.evaluate(rows => rows.map(r => applyInboxRow(Object.assign({ created_at: r.at, source: 'people' }, r)).status), rows);
  const merge = [
    { op_id: 'm1', op: 'log_contact', at, payload: { person_id: 'p-connor', name: 'Connor Darby', date: '2026-11-16', recap: 'Taco Mac with Kai and Hugh', note: '' } },
    { op_id: 'm2', op: 'delete_contact', at, payload: { contact_id: 'c-old', name: 'Conner Darby', date: '2026-11-16' } },
    { op_id: 'm3', op: 'edit_person', at, payload: { person_id: 'p-connor', name: 'Connor Darby', set: { about: 'Taco Mac with Kai and Hugh', importance: 'close' } } },
    { op_id: 'm4', op: 'edit_person', at, payload: { person_id: 'p-kim', name: 'Sarah Kim', set: { links: [{ to: 'p-connor', as: 'friend' }] } } },
    { op_id: 'm5', op: 'delete_person', at, payload: { person_id: 'p-conner', name: 'Conner Darby' } }];
  const st = await apply(merge);
  const after = await page.evaluate(() => ({ ids: peopleList().map(p => p.id), connor: findPerson('p-connor'),
    convs: contactsList().filter(c => !isTombstoned(state.meta.tombstones, 'contacts', c)).map(c => [c.personId, c.recap]) }));
  check('a merge: the conversation moves, the details fill in, the other entry is gone', JSON.stringify(st) === '["applied","applied","applied","applied","applied"]'
    && JSON.stringify(after.ids) === '["p-connor","p-kim"]' && after.connor.importance === 'close'
    && JSON.stringify(after.convs) === '[["p-connor","Taco Mac with Kai and Hugh"]]', JSON.stringify([st, after]));

  // Undo, the way the PC sends it: last change first, all at one moment
  const rec = { id: 'p-conner', name: 'Conner Darby', about: 'Taco Mac with Kai and Hugh', importance: 'close', groups: [], links: [], createdAt: '2026-11-16T00:00:00Z' };
  const later = new Date(Date.now() + 60000).toISOString();
  await page.clock.fastForward(61000);
  const undo = [
    { op_id: 'u5', op: 'restore_person', at: later, payload: { record: rec, name: 'Conner Darby', notes: { who: 'loud', cares: '', approach: '' } } },
    { op_id: 'u4', op: 'edit_person', at: later, payload: { person_id: 'p-kim', name: 'Sarah Kim', set: { links: [{ to: 'p-conner', as: 'friend' }] } } },
    { op_id: 'u3', op: 'edit_person', at: later, payload: { person_id: 'p-connor', name: 'Connor Darby', set: { about: '', importance: '' } } },
    { op_id: 'u2', op: 'restore_contact', at: later, payload: { record: { id: 'c-old', personId: 'p-conner', date: '2026-11-16', recap: 'Taco Mac with Kai and Hugh', note: '' }, name: 'Conner Darby', date: '2026-11-16' } },
    { op_id: 'u1', op: 'delete_contact', at: later, payload: { contact_id: 'm1', name: 'Connor Darby', date: '2026-11-16' } }];
  // rows at one moment come back from Supabase in any order: restore_person must still go first
  const ranked = await page.evaluate(rows => rows.slice().reverse().sort((a, b) => (INBOX_RANK[a.op] ?? 1) - (INBOX_RANK[b.op] ?? 1)).map(r => r.op_id), undo);
  check('restore_person goes before the conversations that come back to it', ranked[0] === 'u5', JSON.stringify(ranked));
  const order = await page.evaluate(ids => ids, ranked);
  const ust = await apply(order.map(id => undo.find(r => r.op_id === id)));
  const back = await page.evaluate(() => ({ conner: findPerson('p-conner'), kim: findPerson('p-kim').links,
    convs: contactsList().filter(c => !isTombstoned(state.meta.tombstones, 'contacts', c)).map(c => [c.personId, c.recap]),
    notes: personNotesData()['p-conner'], live: !!inboxLivePerson(state.meta.tombstones, 'p-conner'), shown: peopleList().map(p => p.id).sort() }));
  check('Undo brings the other entry back with the same id, its conversation and its notes', JSON.stringify(ust) === '["applied","applied","applied","applied","applied"]'
    && back.conner && back.live && back.conner.about === 'Taco Mac with Kai and Hugh' && back.notes.who === 'loud'
    && JSON.stringify(back.convs) === '[["p-conner","Taco Mac with Kai and Hugh"]]' && back.kim[0].to === 'p-conner', JSON.stringify([ust, back]));
  check('its first createdAt is kept apart; the fresh one is after its removal', await page.evaluate(() => {
    const p = findPerson('p-conner'); return p.firstCreatedAt === '2026-11-16T00:00:00Z' && new Date(p.createdAt) > new Date(state.meta.tombstones['people:p-conner']);
  }));
  const synced = await page.evaluate(() => {
    const other = JSON.parse(JSON.stringify(state));   // another device that only knows it was removed
    other.people = other.people.filter(p => p.id !== 'p-conner');
    other.meta.updated_at = new Date(Date.now() - 1000).toISOString();
    const m = mergeStates(state, other, null);
    return m.people.some(p => p.id === 'p-conner');
  });
  check('a sync with a device that saw it removed keeps it', synced);
  const again = (await apply([{ op_id: 'u9', op: 'restore_person', at: later, payload: { record: Object.assign({}, rec, { about: 'changed' }), name: 'Conner Darby' } }]))[0];
  check('restoring someone who is already there changes nothing', again !== 'rejected'
    && await page.evaluate(() => peopleList().filter(p => p.id === 'p-conner').length === 1 && findPerson('p-conner').about === 'Taco Mac with Kai and Hugh'), again);
  check('a record with no id or name is turned away', (await apply([{ op_id: 'u8', op: 'restore_person', at: later, payload: { record: { name: '' } } }]))[0] === 'rejected');
  check('no page errors', errors.length === 0, errors.join(' | '));
  console.log(`\n${pass} passed, ${fail} failed`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
