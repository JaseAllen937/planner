// v128 (Dec 3, Jase: "my explanation is more important because I can say more details"; for a stretch that fits more
// than one category, "allow it to suggest either new categories or picking multiple at once"): the "What were you
// doing?" sheet leads with his words, the category follows them until he picks one, a stretch can carry more than one
// category (the first counts the hours), and he can have his own categories, added from the Hub.
// v140 (Dec 16, Jase: "also remove the auto topic picker completely now that AI puts it into a category"): the
// category no longer follows his words. With none picked, his words save for the sorter on his PC to pick it.
// Run: node scripts/checks/words-first-check.js http://127.0.0.1:8790/index.html
const { chromium } = require('playwright');
const APP = process.argv[2] || 'http://127.0.0.1:8790/index.html';
let pass = 0, fail = 0;
const check = (name, ok, extra) => { if (ok) { pass++; console.log('PASS ' + name); } else { fail++; console.log('FAIL ' + name + (extra ? ' :: ' + extra : '')); } };
const NOW = '2026-12-03T19:30:00';

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addInitScript(() => localStorage.setItem('agendaai_timelog_since_v1', String(new Date('2026-12-03T08:00:00').getTime())));
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.clock.install({ time: new Date(NOW) });
  await page.goto(APP);
  await page.waitForFunction(() => typeof state === 'object' && typeof openGapSheet === 'function');
  await page.clock.pauseAt(new Date('2026-12-03T19:30:30'));
  await page.evaluate(() => document.querySelectorAll('.modal.open').forEach(m => m.classList.remove('open')));
  check('the app is v128 or later', await page.evaluate(() => Number(APP_VERSION.slice(1)) >= 128));

  const gap = (h1, m1, h2, m2) => ({ date: '2026-12-03', start: new Date(2026, 11, 3, h1, m1).getTime(), end: new Date(2026, 11, 3, h2, m2).getTime() });
  const openGap = (g) => page.evaluate(g => { closeGapSheet(false); openGapSheet({ mode: 'gap', gap: g, n: 1 }); }, g);
  const sheet = () => page.evaluate(() => {
    const p = document.getElementById('gap-panel');
    const kids = [...p.children].map(x => x.id || x.className);
    return { order: kids, auto: !!p.querySelector('.gap-cat.auto'), on: [...p.querySelectorAll('.gap-cat.on')].map(b => b.dataset.cat),
      also: [...p.querySelectorAll('.gap-cat.on.tag')].map(b => b.dataset.cat), head: (p.querySelector('.gap-cats-head') || {}).textContent || '',
      save: p.querySelector('.gap-save').disabled, saveText: p.querySelector('.gap-save').textContent,
      focused: document.activeElement && document.activeElement.id, max: Number(document.getElementById('gap-note').getAttribute('maxlength')),
      tag: document.getElementById('gap-note').tagName };
  });
  const type = async (text) => { await page.fill('#gap-note', ''); await page.type('#gap-note', text, { delay: 0 }); };
  const last = () => page.evaluate(() => { const r = state.timeLog[state.timeLog.length - 1]; return r && { cat: r.cat, tags: r.tags || null, note: r.note, catFrom: r.catFrom || null }; });

  // 1. Words first
  await openGap(gap(16, 0, 17, 0));
  await page.waitForTimeout(120);
  let s = await sheet();
  const iNote = s.order.indexOf('gap-note'), iCats = s.order.indexOf('gap-cats-wrap');
  check('the sheet asks for his words first: the text box comes before the categories, with room to write',
    iNote >= 0 && iCats > iNote && s.tag === 'TEXTAREA' && s.max === 500, JSON.stringify(s.order));
  check('the text box has the cursor when the sheet opens', s.focused === 'gap-note', s.focused);
  check('with nothing said and nothing picked, Save waits', s.save === true && /Say what/.test(s.saveText), s.saveText);

  // 2. v140: typing never picks a category; his tap does
  await type('called Vincent about the pilot');
  s = await sheet();
  check('typing picks nothing (v140), says his words get sorted, and he can save', !s.auto && s.on.length === 0 && /get sorted for you/.test(s.head) && s.save === false, JSON.stringify(s));
  await type('scrolling tiktok before bed');
  s = await sheet();
  check('still nothing picked as he types more', s.on.length === 0, JSON.stringify(s));
  await page.click('.gap-cat[data-cat="rest"]');
  s = await sheet();
  check('his tap picks it', !s.auto && s.on.length === 1 && s.on[0] === 'rest', JSON.stringify(s));
  await page.type('#gap-note', ' youtube', { delay: 0 });
  s = await sheet();
  check('once he picks, typing more never changes his pick', !s.auto && s.on[0] === 'rest', JSON.stringify(s));
  await page.click('.gap-save');
  let r = await last();
  check('his pick and his words are saved, as his (nothing for the sorter)', r && r.cat === 'rest' && r.note === 'scrolling tiktok before bed youtube' && !r.tags && r.catFrom === null, JSON.stringify(r));

  // 3. Words alone are enough
  await openGap(gap(17, 0, 17, 45));
  await type('ate dinner with everyone');
  await page.click('.gap-save');
  r = await last();
  check('words alone save as they are, for the sorter to pick the category (v140)', r && r.cat === 'other' && r.catFrom === 'words' && r.note === 'ate dinner with everyone', JSON.stringify(r));
  await openGap(gap(17, 45, 18, 15));
  await type('sorted out the garage thing');
  s = await sheet();
  check('words that point nowhere still let him save', s.save === false && s.on.length === 0, JSON.stringify(s));
  await page.click('.gap-save');
  r = await last();
  check('and they save with his words kept, waiting for the sorter', r && r.cat === 'other' && r.catFrom === 'words' && r.note === 'sorted out the garage thing', JSON.stringify(r));

  // 4. More than one category; the first counts the hours
  await openGap(gap(18, 15, 19, 15));
  await page.click('.gap-cat[data-cat="business"]');
  await page.click('.gap-cat[data-cat="phone"]');
  s = await sheet();
  check('a second tap adds it as "also"; the first stays the one that counts', s.on[0] === 'business' && JSON.stringify(s.also) === '["phone"]' && /first counts the hours/.test(s.head), JSON.stringify(s));
  await page.click('.gap-cat[data-cat="friends"]');
  await page.click('.gap-cat[data-cat="family"]');
  await page.click('.gap-cat[data-cat="meals"]');
  s = await sheet();
  check('at most 3 extra categories on one stretch', s.also.length === 3 && !s.also.includes('meals'), JSON.stringify(s.also));
  await page.click('.gap-cat[data-cat="family"]');
  await page.click('.gap-cat[data-cat="friends"]');
  await type('call with Vincent about the pilot');
  s = await sheet();
  check('typing after he picked leaves his picks alone', s.on[0] === 'business' && JSON.stringify(s.also) === '["phone"]' && !s.auto, JSON.stringify(s));
  await page.click('.gap-save');
  r = await last();
  check('it saves the first as the category and the others as tags', r && r.cat === 'business' && JSON.stringify(r.tags) === '["phone"]', JSON.stringify(r));
  const view = await page.evaluate(() => {
    switchTab('upcoming'); upView = 'day'; upDate = null; renderUpcoming();
    const seg = upSegments('2026-12-03').find(x => x.kind === 'entry' && x.label.startsWith('Business'));
    const sf = upSoFar('2026-12-03');
    return { label: seg && seg.label, totals: sf.totals.map(t => t.label), blocks: [...document.querySelectorAll('.up-k-entry .up-blk-t')].map(b => b.textContent) };
  });
  check('the calendar block says "Business + Phone"', view.label === 'Business + Phone' && view.blocks.some(t => t.startsWith('Business + Phone')), JSON.stringify(view));
  check('the hour count puts that hour under Business alone', view.totals.includes('Business') && !view.totals.some(t => t.includes('+')), JSON.stringify(view.totals));
  await page.evaluate(() => { const r = state.timeLog[state.timeLog.length - 1]; openGapSheet({ mode: 'edit', entryId: r.id }); });
  s = await sheet();
  check('opening it again shows both, the first still the one that counts', s.on[0] === 'business' && JSON.stringify(s.also) === '["phone"]', JSON.stringify(s));
  await page.click('.gap-cat[data-cat="business"]');
  s = await sheet();
  check('taking the first off makes the next one count', s.on[0] === 'phone' && s.also.length === 0, JSON.stringify(s));
  await page.click('.gap-save');
  r = await last();
  check('and saving drops the old tags', r && r.cat === 'phone' && r.tags === null, JSON.stringify(r));

  // 5. Long words fit
  const long = 'Worked through the CSCI chapter 9 practice set, '.repeat(9).slice(0, 450);
  await openGap(gap(19, 15, 19, 30));
  await page.fill('#gap-note', long);
  await page.evaluate(() => document.getElementById('gap-note').dispatchEvent(new Event('input', { bubbles: true })));
  await page.click('.gap-save');
  r = await last();
  check('a 450-character answer is kept whole', r && r.note === long.trim() && r.catFrom === 'words', `${r && r.note.length} ${r && r.cat}`);

  // 6. From the Hub: tags on logged time, his own categories
  const apply = (row) => page.evaluate(row => applyInboxRow(Object.assign({ created_at: new Date().toISOString(), source: 'assistant' }, row)), row);
  const iso = (h, m) => new Date(2026, 11, 3, h, m).toISOString();
  let res = await apply({ op_id: 'a1', op: 'log_time', payload: { start: iso(12, 0), end: iso(13, 0), cat: 'friends', note: 'lunch with Kai', tags: ['meals'] } });
  check('the Hub can log time with more than one category', res.status === 'applied' && JSON.stringify(await page.evaluate(() => state.timeLog.find(x => x.id === 'a1').tags)) === '["meals"]', JSON.stringify(res));
  const bad = [];
  for (const [id, tags] of [['b1', ['friends']], ['b2', ['nope']], ['b3', ['meals', 'phone', 'rest', 'travel']], ['b4', 'meals'], ['b5', ['unknown']]]) {
    const x = await apply({ op_id: id, op: 'log_time', payload: { start: iso(9, 0), end: iso(9, 30), cat: 'friends', note: '', tags } });
    if (x.status !== 'rejected' || (id === 'b4' && x.note !== 'tags must be a list')) bad.push(id);
  }
  check('tags that repeat the category, are unknown, number more than 3, or aren\'t a list are turned away', bad.length === 0, bad.join(','));
  res = await apply({ op_id: 'c1', op: 'add_time_cat', payload: { cat_id: 'c-content-creation', label: 'Content creation', color: 'plum' } });
  const chips = await page.evaluate(() => { openGapSheet({ mode: 'gap', gap: { date: '2026-12-03', start: new Date(2026, 11, 3, 8, 0).getTime(), end: new Date(2026, 11, 3, 8, 45).getTime() }, n: 1 });
    return [...document.querySelectorAll('.gap-cat')].map(b => b.dataset.cat); });
  check('a category he OKs in the Hub shows up as a choice, before Other', res.status === 'applied' && chips.includes('c-content-creation') && chips.indexOf('c-content-creation') < chips.indexOf('other'), JSON.stringify(chips));
  await type('edited the content for tiktok');
  s = await sheet();
  check('his own category isn\'t picked from his words either (v140)', s.on.length === 0, JSON.stringify(s));
  await page.click('.gap-cat[data-cat="c-content-creation"]');
  await page.click('.gap-save');
  r = await last();
  check('time saves under his own category', r && r.cat === 'c-content-creation', JSON.stringify(r));
  const dup = await apply({ op_id: 'c2', op: 'add_time_cat', payload: { cat_id: 'c-content-2', label: 'content CREATION' } });
  const dupBuilt = await apply({ op_id: 'c3', op: 'add_time_cat', payload: { cat_id: 'c-school', label: 'School' } });
  const badId = await apply({ op_id: 'c4', op: 'add_time_cat', payload: { cat_id: 'Content!', label: 'Stuff' } });
  const badLabel = await apply({ op_id: 'c5', op: 'add_time_cat', payload: { cat_id: 'c-long', label: 'x'.repeat(25) } });
  check('a name he already has, a bad id or a name over 24 characters is turned away',
    dup.status === 'rejected' && dupBuilt.status === 'rejected' && badId.status === 'rejected' && badLabel.status === 'rejected', JSON.stringify([dup, dupBuilt, badId, badLabel].map(x => x.note)));
  const color = await page.evaluate(() => { const c = timeCatsCustom().find(x => x.id === 'c-content-creation'); return c && c.color; });
  await apply({ op_id: 'c8', op: 'add_time_cat', payload: { cat_id: 'c-odd-color', label: 'Odd color', color: 'url(javascript:x)' } });
  const stored = await page.evaluate(() => (state.timeCats.find(c => c.id === 'c-odd-color') || {}).color);
  check('its color comes from the fixed palette by key, and anything else is stored as a plain key', color === '#9b4f96' && stored === 'slate', `${color} ${stored}`);
  res = await apply({ op_id: 'c6', op: 'delete_time_cat', payload: { cat_id: 'c-content-creation' } });
  const after = await page.evaluate(() => ({ chips: timeCatIds(), label: timeCat('c-content-creation').label,
    seg: upSegments('2026-12-03').some(x => x.kind === 'entry' && x.label === 'Content creation') }));
  check('removing it takes it off the choices, but time logged under it keeps its name', res.status === 'applied' && !after.chips.includes('c-content-creation') && after.label === 'Content creation' && after.seg, JSON.stringify(after));
  const logHidden = await apply({ op_id: 'a2', op: 'log_time', payload: { start: iso(10, 0), end: iso(10, 30), cat: 'c-content-creation', note: '' } });
  check('new time can\'t go under a removed category', logHidden.status === 'rejected', JSON.stringify(logHidden));
  res = await apply({ op_id: 'c7', op: 'add_time_cat', payload: { cat_id: 'c-content-creation', label: 'Content creation', color: 'plum' } });
  check('Undo (adding it back) brings the same category back', res.status === 'applied' && await page.evaluate(() => timeCatIds().includes('c-content-creation') && state.timeCats.filter(c => c.id === 'c-content-creation').length === 1));
  const many = [];
  for (let i = 0; i < 12; i++) many.push((await apply({ op_id: 'm' + i, op: 'add_time_cat', payload: { cat_id: 'c-extra-' + i, label: 'Extra ' + i } })).status);
  check('at most 12 of his own categories', many.filter(x => x === 'applied').length === 10 && many[10] === 'rejected', many.join(','));
  check('his categories merge across devices like his logged time', await page.evaluate(() => MERGE_COLLECTIONS.some(c => c.key === 'timeCats') && Array.isArray(seedState().timeCats)));
  check('no page errors', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
