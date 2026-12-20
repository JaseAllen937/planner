// v141 (Dec 18). Jase couldn't add a focus session for his new Pelora project, in the app (6 types at most) or from
// the Hub (no way to add a type): "raise the cap to infinate. I will delete when needed".
// Run: node scripts/checks/focus-types-check.js http://127.0.0.1:8790/index.html
const { chromium } = require('playwright');
const APP = process.argv[2] || 'http://127.0.0.1:8790/index.html';
let pass = 0, fail = 0;
const check = (name, ok, extra) => { if (ok) { pass++; console.log('PASS ' + name); } else { fail++; console.log('FAIL ' + name + (extra ? ' :: ' + extra : '')); } };

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(APP);
  await page.waitForFunction(() => typeof state === 'object' && typeof openFocusTypesSheet === 'function');
  await page.evaluate(() => document.querySelectorAll('.modal.open').forEach(m => m.classList.remove('open')));
  check('the app is v141 or later', await page.evaluate(() => Number(APP_VERSION.slice(1)) >= 141));
  const sw = await page.evaluate(async () => (await fetch('sw.js')).text());
  check('the offline copy matches the app', (sw.match(/const VERSION = '(v\d+)'/) || [])[1] === await page.evaluate(() => APP_VERSION));

  // 1. No cap in the app: add types until there are 9 active
  const names = ['Pelora', 'BSI', 'Roblox', 'Calc', 'CSCI', 'Gym', 'Chess', 'Reading 2'];
  const before = await page.evaluate(() => focusTypesActive().length);
  for (const n of names) {
    await page.evaluate(() => openFocusTypesSheet());
    const form = await page.$('#ft-new-input');
    if (!form) break;
    await page.fill('#ft-new-input', n);
    await page.evaluate(() => { const i = document.getElementById('ft-new-input'); i.dispatchEvent(new Event('input', { bubbles: true })); });
    await page.click('[data-ftact="add"]');
  }
  let st = await page.evaluate(() => ({ active: focusTypesActive().length, form: !!document.getElementById('ft-new-input'),
    capNote: !!document.querySelector('.ft-cap-note'), pelora: focusTypesActive().some(t => t.label === 'Pelora') }));
  check('he can keep adding focus types past 6, and the form never goes away', st.active === before + names.length && st.active > 6 && st.form && !st.capNote && st.pelora, JSON.stringify([before, st]));
  await page.evaluate(() => { const close = document.querySelector('[data-ftact="close"]'); if (close) close.click(); });
  await page.evaluate(() => { if (typeof render === 'function') render(); });
  const picker = await page.evaluate(() => { openFocusOverlay && openFocusOverlay(); return document.querySelectorAll('#focus-type-tabs button').length; }).catch(() => -1);
  check('the picker shows every active type', picker === st.active, String(picker));
  await page.evaluate(() => { if (typeof closeFocusOverlay === 'function') closeFocusOverlay(); });

  // 2. The Hub adds one
  const apply = row => page.evaluate(row => applyInboxRow(Object.assign({ created_at: new Date().toISOString(), source: 'agentkit' }, row)), row);
  let r = await apply({ op_id: 'ft1', op: 'add_focus_type', payload: { type_id: 'ft1', label: 'Solara', color: 'amber' } });
  let t = await page.evaluate(() => state.focusTypes.find(x => x.id === 'ft1'));
  check('the Hub can add a focus type', r.status === 'applied' && t && t.label === 'Solara' && t.color === 'amber' && !t.archived, JSON.stringify([r, t]));
  r = await apply({ op_id: 'ft1', op: 'add_focus_type', payload: { type_id: 'ft1', label: 'Solara' } });
  check('the same one twice changes nothing', r.status === 'applied' && r.note === 'already present' && !r.changed && (await page.evaluate(() => state.focusTypes.filter(x => x.label === 'Solara').length)) === 1, JSON.stringify(r));
  const bad1 = await apply({ op_id: 'ftx', op: 'add_focus_type', payload: { label: 'No id' } });
  const bad2 = await apply({ op_id: 'fty', op: 'add_focus_type', payload: { type_id: 'y'.repeat(65), label: 'Long id' } });
  check('a type without a proper id is turned away', bad1.status === 'rejected' && bad2.status === 'rejected', JSON.stringify([bad1, bad2]));
  r = await apply({ op_id: 'ft2', op: 'add_focus_type', payload: { type_id: 'ft2', label: 'pelora' } });
  check('a name he already has is turned away', r.status === 'rejected', JSON.stringify(r));
  r = await apply({ op_id: 'ft3', op: 'add_focus_type', payload: { type_id: 'ft3', label: 'x'.repeat(20) } });
  check('a name over 14 characters is turned away', r.status === 'rejected', JSON.stringify(r));
  r = await apply({ op_id: 'ft4', op: 'add_focus_type', payload: { type_id: 'ft4', label: '<img src=x onerror=alert(1)>' } });
  check('a name with markup is turned away', r.status === 'rejected', JSON.stringify(r));
  r = await apply({ op_id: 'ft5', op: 'add_focus_type', payload: { type_id: 'ft5', label: 'Odd color', color: 'url(x)' } });
  t = await page.evaluate(() => state.focusTypes.find(x => x.id === 'ft5'));
  check('a color it doesn\'t know becomes blue', r.status === 'applied' && t.color === 'blue', JSON.stringify(t));

  // 3. A session under the new type, sent with it (the type goes first)
  check('a focus type goes in before the sessions sent with it', await page.evaluate(() => INBOX_RANK.add_focus_type === 0 && INBOX_RANK.archive_focus_type === 0));
  check('older copies retry the new ops', await page.evaluate(() => INBOX_V104_OPS.includes('add_focus_type') && INBOX_V104_OPS.includes('archive_focus_type')));
  const now = Date.now();
  r = await apply({ op_id: 'fs1', op: 'restore_focus_session', payload: { record: { id: 'fs1', date: new Date(now).toISOString().slice(0, 10),
    start: new Date(now - 3600e3).toISOString(), end: new Date(now - 1800e3).toISOString(), type: 'ft1', lapses: 0 } } });
  check('a session logged under it is saved with it', r.status === 'applied' && await page.evaluate(() => state.focusSessions.some(x => x.id === 'fs1' && x.type === 'ft1')), JSON.stringify(r));

  // 4. Archive and bring back
  r = await apply({ op_id: 'a1', op: 'archive_focus_type', payload: { type_id: 'ft1', archived: true } });
  st = await page.evaluate(() => ({ t: state.focusTypes.find(x => x.id === 'ft1'), sess: state.focusSessions.find(x => x.id === 'fs1') }));
  check('archiving takes it off the picker and its sessions keep it', r.status === 'applied' && st.t.archived && st.sess.type === 'ft1', JSON.stringify(st));
  r = await apply({ op_id: 'a2', op: 'archive_focus_type', payload: { type_id: 'ft1', archived: true } });
  check('archiving twice changes nothing', r.status === 'applied' && r.note === 'already archived' && !r.changed, JSON.stringify(r));
  r = await apply({ op_id: 'a3', op: 'add_focus_type', payload: { type_id: 'ft1', label: 'Solara', color: 'teal' } });
  t = await page.evaluate(() => state.focusTypes.find(x => x.id === 'ft1'));
  check('adding an archived one brings it back', r.status === 'applied' && !t.archived && t.color === 'teal', JSON.stringify(t));
  r = await apply({ op_id: 'a4', op: 'archive_focus_type', payload: { type_id: 'ft1', archived: true } });
  r = await apply({ op_id: 'a5', op: 'archive_focus_type', payload: { type_id: 'ft1', archived: false } });
  check('Undo of an archive brings it back', r.status === 'applied' && !(await page.evaluate(() => state.focusTypes.find(x => x.id === 'ft1').archived)), JSON.stringify(r));
  await page.evaluate(() => { state.focusLastType = 'ft1'; });
  await apply({ op_id: 'a6', op: 'archive_focus_type', payload: { type_id: 'ft1', archived: true } });
  check('archiving the type he used last moves his pick to an active one', await page.evaluate(() => state.focusLastType !== 'ft1' && focusTypesActive().some(t => t.id === state.focusLastType)));
  r = await apply({ op_id: 'a7', op: 'archive_focus_type', payload: { type_id: 'nope', archived: true } });
  check('a type that isn\'t there is turned away', r.status === 'rejected', JSON.stringify(r));
  // his only active type stays
  await page.evaluate(() => { state.focusTypes.forEach((t, i) => { t.archived = i !== 0; }); });
  const only = await page.evaluate(() => state.focusTypes[0].id);
  r = await apply({ op_id: 'a8', op: 'archive_focus_type', payload: { type_id: only, archived: true } });
  check('his only active type can\'t be archived', r.status === 'rejected', JSON.stringify(r));

  check('no page errors', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
