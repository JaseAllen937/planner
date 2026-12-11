// v125 (Nov 30, Jase: the morning card "is very messy and unorganized"): the card in rows, Yesterday under it, older
// cards still show, the PC's pings keep their own tag. Run: node scripts/checks/morning-card-check.js http://127.0.0.1:8790/index.html
const { chromium } = require('playwright');
const url = process.argv[2] || 'http://127.0.0.1:8790/index.html';
let pass = 0, fail = 0;
const check = (name, ok, extra) => { if (ok) { pass++; console.log('PASS ' + name); } else { fail++; console.log('FAIL ' + name + (extra ? ' :: ' + extra : '')); } };
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(url);
  await page.waitForTimeout(1000);
  const show = card => page.evaluate(async card => {
    morningCard = { day: todayDate(), at: Date.now(), card };
    document.querySelectorAll('.modal.open').forEach(m => m.classList.remove('open'));
    await showIGetTo(true, true);
    const m = document.getElementById('iget-modal');
    return { open: m.classList.contains('open'), sub: document.getElementById('iget-sub').textContent,
      heads: [...m.querySelectorAll('.iget-head')].map(x => x.textContent),
      rows: [...m.querySelectorAll('.iget-row')].map(r => [r.querySelector('.iget-when').textContent, r.querySelector('.iget-what').textContent]),
      yday: [...m.querySelectorAll('.iget-yday div, .iget-yline, .iget-sec > .iget-quote')].map(x => x.textContent),   // v136: old lines as rows
      note: document.getElementById('iget-note').hidden ? null : document.getElementById('iget-note').textContent,
      html: document.getElementById('iget-list').innerHTML };
  }, card);
  let r = await show({ line: 'CSCI final prep today, HIST post tonight.', items: [{ when: '10am', what: 'Calc study block' },
    { when: '2pm', what: 'CSCI Bytecode Drill' }, { when: 'Tonight', what: 'Post HIST Unit 7 + 2 replies' }],
    yesterday: ['School 3h 10m · Phone 2h 40m', 'CSCI study (8pm to 9pm) went to Phone'], note: 'Headphones on for the drill.' });
  check('the card shows today in rows of when and what', r.open && JSON.stringify(r.rows) === JSON.stringify([['10am', 'Calc study block'], ['2pm', 'CSCI Bytecode Drill'], ['Tonight', 'Post HIST Unit 7 + 2 replies']]), JSON.stringify(r));
  check('Yesterday sits under today with its two lines', JSON.stringify(r.heads) === '["Today","Yesterday"]' && r.yday.length === 2 && r.yday[1] === 'CSCI study (8pm to 9pm) went to Phone', JSON.stringify(r));
  check('the headline and the note still show', r.sub === 'CSCI final prep today, HIST post tonight.' && r.note === 'Headphones on for the drill.');
  r = await show({ line: 'A light day.', items: ['Gather my graded Calc tests', 'Gym at 5'], note: '' });
  check('a card from before v125 (plain lines) still shows, as rows', JSON.stringify(r.rows) === JSON.stringify([['', 'Gather my graded Calc tests'], ['', 'Gym at 5']]) && r.note === null && !r.heads.includes('Yesterday'), JSON.stringify(r));
  const APP_VERSION_SEEN = await page.evaluate(() => APP_VERSION.slice(1));
  r = await show({ line: 'x', items: [{ when: '<b>9am</b>', what: '<img src=x onerror=alert(1)>' }, { when: '1pm' }, 'six', 'seven', 'eight', 'nine', 'ten'], yesterday: ['<i>y</i>', 'two', 'three', 'four'] });
  check('nothing in a card can inject markup', !r.html.includes('<img') && !r.html.includes('<b>') && !r.html.includes('<i>'), r.html);
  check('at most 5 rows and 3 Yesterday lines (v128: hours, his words, what slipped); a row needs its what', r.rows.length === 5 && r.yday.length === (Number(APP_VERSION_SEEN) >= 128 ? 3 : 2) && r.rows[1][1] === 'six', JSON.stringify(r.rows));
  // v136 (Dec 11, Jase: "to me this is not visually appealing in the slightest")
  const look = await page.evaluate(async () => {
    const today = todayDate();
    weekItemsList().push({ id: 'wk1', week: today, text: '10 hours of study time', work: false, target: 10, unit: 'h', cat: 'school',
      slots: [{ date: today, time: '15:00', min: 120 }, { date: addDays(today, 1), time: '09:00', min: 60 }], order: 1, createdAt: '2026-12-10T22:00:00Z' },
      { id: 'wk2', week: today, text: 'List 5 bats', work: false, doneDate: today, slots: [{ date: today, time: '13:00', min: 30 }], order: 2 },
      { id: 'wk3', week: today, text: 'Call 3 shops', work: true, slots: [{ date: today, time: '09:30', min: 30 }], order: 3 });
    morningCard = { day: today, at: Date.now(), card: { line: 'Light day.', items: [{ when: 'Morning', what: 'Gym' }, { when: '11am', what: 'Calc review' }, { when: '6pm', what: 'Dinner' }],
      yesterday: ['Business 3h 59m · Rest / fun 3h 30m', 'You: "Played chess"', 'Phone + Rest 5h 10m, usual 3h 58m'],
      yday: { hours: [['Business', 239], ['Rest / fun', 210], ['Phone', 100], ['Mystery', 20], ['Sleep', 0]], words: ['Played chess for way to long.', 'Working on new Roblox idea', 'third'],
        down: { min: 310, usual: 238 }, plans: ['CSCI study (8pm to 9pm) went to Phone'] },
      note: 'Action, not motion.' } };
    document.querySelectorAll('.modal.open').forEach(m => m.classList.remove('open'));
    await showIGetTo(true, true);
    const m = document.getElementById('iget-modal');
    const segs = [...m.querySelectorAll('.iget-bar span')];
    const out = {
      date: document.getElementById('iget-date').textContent,
      rows: [...m.querySelectorAll('.iget-row')].map(r => r.querySelector('.iget-when').textContent + ' ' + r.querySelector('.iget-what').childNodes[0].textContent),
      weekSub: [...m.querySelectorAll('.iget-row-week small')].map(x => x.textContent).join('|'),
      head: [...m.querySelectorAll('.iget-head')].map(x => x.textContent),
      grow: segs.map(x => x.style.flexGrow), colors: segs.map(x => getComputedStyle(x).backgroundColor),
      key: [...m.querySelectorAll('.iget-key-item')].map(x => x.textContent.replace(/\s+/g, ' ').trim()),
      quotes: [...m.querySelectorAll('.iget-quote')].map(x => x.textContent), clamp: getComputedStyle(m.querySelector('.iget-quote')).webkitLineClamp,
      flags: [...m.querySelectorAll('.iget-flag')].map(x => x.textContent),
      oldLines: m.querySelectorAll('.iget-yline').length,
      panelW: m.querySelector('.iget-panel').getBoundingClientRect().width, scrollW: document.documentElement.scrollWidth,
    };
    weekItemsList().splice(-3, 3);
    return out;
  });
  check('v136: the date sits over the headline', /\w+day, \w+ \d+/.test(look.date), look.date);
  check('v136: Today runs in time order, with today\'s week list blocks (open ones only) in their places',
    JSON.stringify(look.rows) === JSON.stringify(['Morning Gym', '9:30am Call 3 shops', '11am Calc review', '3pm 10 hours of study time', '6pm Dinner'])
    && look.weekSub === 'Week list · 30m|Week list · 2h', JSON.stringify(look));
  check('v136: Yesterday says how much was logged', look.head[1] === 'Yesterday9h 29m logged', JSON.stringify(look.head));
  check('v136: a bar sized by the hours, in each category\'s own color, nothing for a zero', JSON.stringify(look.grow) === '["239","210","100","20"]'
    && look.colors[0] === 'rgb(47, 158, 102)' && look.colors[1] === 'rgb(138, 92, 224)' && look.colors[2] === 'rgb(210, 62, 87)'
    && new Set(look.colors).size === 4, JSON.stringify(look));
  check('v136: a key with each category and its time', JSON.stringify(look.key) === JSON.stringify(['Business 3h 59m', 'Rest / fun 3h 30m', 'Phone 1h 40m', 'Mystery 20m']), JSON.stringify(look.key));
  check('v136: his words as quotes, two at most, two lines each', JSON.stringify(look.quotes) === JSON.stringify(['Played chess for way to long.', 'Working on new Roblox idea']) && look.clamp === '2', JSON.stringify(look));
  check('v136: downtime over his usual and a slipped plan as flags, not the old lines', JSON.stringify(look.flags) === JSON.stringify(['Phone + Rest 5h 10m, 1h 12m over your usual 3h 58m', 'CSCI study (8pm to 9pm) went to Phone']) && look.oldLines === 0, JSON.stringify(look.flags));
  check('v136: it fits a phone with room at the edges and no sideways scroll', look.panelW <= 358 && look.scrollW <= 390, JSON.stringify(look));
  const many = await page.evaluate(() => {
    const today = todayDate();
    const times = ['20:00', '08:00', '19:00', '09:00', '18:00', '10:00'];
    weekItemsList().push({ id: 'wk9', week: today, text: 'Many', work: false, slots: times.map(t => ({ date: today, time: t, min: 30 })), order: 9 });
    const got = igetWeekToday(today).map(x => x.time);
    weekItemsList().pop();
    return got;
  });
  check('v136: with more blocks today than fit, the earliest five show', JSON.stringify(many) === JSON.stringify(['08:00', '09:00', '10:00', '18:00', '19:00']), JSON.stringify(many));
  const bad = await page.evaluate(async () => {
    morningCard = { day: todayDate(), at: Date.now(), card: { line: 'x', yday: { hours: [['<b>B</b>', 60], 'junk', ['X', 'NaN']], words: ['<img src=x onerror=alert(1)>', 5], down: { min: 'x' }, plans: ['<i>p</i>'] } } };
    document.querySelectorAll('.modal.open').forEach(m => m.classList.remove('open'));
    await showIGetTo(true, true);
    const h = document.getElementById('iget-list').innerHTML;
    return { h, flags: document.querySelectorAll('.iget-flag').length, segs: document.querySelectorAll('.iget-bar span').length };
  });
  check('v136: nothing in the numbers can inject markup, and junk is left out', !bad.h.includes('<img') && !bad.h.includes('<b>B') && !bad.h.includes('<i>p') && bad.h.includes('&lt;b&gt;B')
    && bad.segs === 1 && bad.flags === 1, JSON.stringify(bad));
  const noY = await page.evaluate(async () => {
    morningCard = { day: todayDate(), at: Date.now(), card: { line: 'x', yday: { hours: [], words: [], down: null, plans: [] }, yesterday: ['Business 2h', 'You: "a line"'] } };
    document.querySelectorAll('.modal.open').forEach(m => m.classList.remove('open'));
    await showIGetTo(true, true);
    const m = document.getElementById('iget-modal');
    return { lines: [...m.querySelectorAll('.iget-yline')].map(x => x.textContent), quotes: [...m.querySelectorAll('.iget-quote')].map(x => x.textContent) };
  });
  check('v136: an empty Yesterday falls back to the old lines, his words as a quote', JSON.stringify(noY) === JSON.stringify({ lines: ['Business 2h'], quotes: ['"a line"'] }), JSON.stringify(noY));
  r = await show(null);
  check('no card: today’s to-dos as before', r.open && r.sub.includes('I have to'));
  const sw = await (await page.request.get(url.replace(/index\.html$/, 'sw.js'))).text();
  check('a ping keeps its own tag, so it never replaces the daily reminder', /tag: \(typeof data\.tag === 'string' && data\.tag\) \? data\.tag : 'agendaai-daily'/.test(sw) && /VERSION = 'v1(2[5-9]|[3-9]\d)'/.test(sw));
  check('the app is v125 or later and keeps each device on the current push key', await page.evaluate(() => Number(APP_VERSION.slice(1)) >= 125 && typeof refreshPushKey === 'function'));
  await page.context().grantPermissions(['notifications']);
  check('without reminders on, the push key check never touches push', await page.evaluate(async () => {
    const keep = localStorage.getItem(SESSION_KEY);
    localStorage.setItem(SESSION_KEY, JSON.stringify({ user_id: 'u1', access_token: 't' }));
    localStorage.setItem(REMINDERS_ON_KEY, 'false');
    window.__swTouched = false;
    Object.defineProperty(Notification, 'permission', { configurable: true, get: () => 'granted' });
    Object.defineProperty(navigator.serviceWorker, 'ready', { configurable: true, get() { window.__swTouched = true;
      return Promise.resolve({ pushManager: { getSubscription: async () => null } }); } });
    const r = await refreshPushKey();
    if (keep == null) localStorage.removeItem(SESSION_KEY); else localStorage.setItem(SESSION_KEY, keep);
    return r === false && window.__swTouched === false;
  }));
  check('no page errors', errors.length === 0, errors.join(' | '));
  console.log(`${pass}/${pass + fail} passed`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
