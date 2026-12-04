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
      yday: [...m.querySelectorAll('.iget-yday div')].map(x => x.textContent),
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
