// v127 (Dec 3, Jase picked "do warm paper" from the color scheme canvas): the app and the Hub wear Warm Paper. Cream
// paper, warm brown ink, one terracotta accent, the icon to match. Category and focus colors stay as they were.
// Run: node scripts/checks/warm-paper-check.js http://127.0.0.1:8790/
const { chromium } = require('playwright');
const base = (process.argv[2] || 'http://127.0.0.1:8790/').replace(/index\.html$/, '');
let pass = 0, fail = 0;
const check = (name, ok, extra) => { if (ok) { pass++; console.log('PASS ' + name); } else { fail++; console.log('FAIL ' + name + (extra ? ' :: ' + extra : '')); } };

// Colors that belong to the old cobalt look. None may be left in any rule or on any element.
const OLD = ['rgb(54, 87, 232)', 'rgba(54, 87, 232,', 'rgb(44, 75, 214)', 'rgb(42, 69, 196)', 'rgb(246, 246, 247)',
  'rgba(246, 246, 247,', 'rgb(240, 240, 242)', 'rgb(139, 141, 150)', 'rgb(17, 17, 20)', 'rgba(17, 17, 26,', 'rgba(16, 17, 26,',
  'rgba(60, 60, 67,', 'rgb(180, 97, 10)', 'rgba(255, 255, 255, 0.9', 'rgba(0, 0, 0, 0.72)', 'rgba(0, 0, 0, 0.32)', 'rgba(17, 17, 20,',
  'rgba(28, 28, 30,'];

// Shared by both pages: every stylesheet rule's text, and the painted colors of every element on screen.
const scanPage = () => {
  const old = window.__OLD;
  const hits = [];
  for (const sh of document.styleSheets) {
    let rules = [];
    try { rules = [...sh.cssRules]; } catch { continue; }
    const walk = list => list.forEach(r => {
      if (r.cssRules) walk([...r.cssRules]);
      const t = r.cssText || '';
      old.forEach(o => { if (t.includes(o)) hits.push('rule ' + t.slice(0, 90)); });
    });
    walk(rules);
  }
  document.querySelectorAll('*').forEach(el => {
    const cs = getComputedStyle(el);
    const painted = [cs.color, cs.backgroundColor, cs.borderTopColor, cs.borderBottomColor, cs.boxShadow, cs.backgroundImage].join(' | ');
    old.forEach(o => { if (painted.includes(o)) hits.push('element ' + el.tagName + '.' + el.className + ' ' + o); });
  });
  return hits;
};

const lum = hex => {
  const v = hex.replace('#', '').match(/../g).map(x => parseInt(x, 16) / 255).map(c => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
};
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
// An rgba() over a solid ground, as a hex
const over = (rgba, ground) => {
  const m = rgba.match(/rgba?\(([^)]+)\)/)[1].split(',').map(s => parseFloat(s));
  const a = m.length > 3 ? m[3] : 1;
  const g = ground.replace('#', '').match(/../g).map(x => parseInt(x, 16));
  return '#' + [0, 1, 2].map(i => Math.round(m[i] * a + g[i] * (1 - a)).toString(16).padStart(2, '0')).join('');
};

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addInitScript(old => { window.__OLD = old; }, OLD);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(base + 'index.html');
  await page.waitForTimeout(1200);

  const tok = await page.evaluate(() => {
    const cs = getComputedStyle(document.documentElement);
    const v = n => cs.getPropertyValue(n).trim().toLowerCase();
    return { bg: v('--bg'), card: v('--card'), inset: v('--surface-inset'), text: v('--text-primary'), text2: v('--text-secondary'),
      text3: v('--text-tertiary'), accent: v('--accent'), accent2: v('--accent-2'), soft: v('--accent-soft'), ink: v('--accent-ink'),
      danger: v('--danger'), prioHigh: v('--prio-high'), sep: v('--separator'),
      body: getComputedStyle(document.body).backgroundColor,
      meta: document.querySelector('meta[name="theme-color"]').content.toLowerCase(),
      version: APP_VERSION,
      cats: TIME_CATS.map(c => c.id + c.color).join(','),
      focus: JSON.stringify(FOCUS_TYPE_COLORS) };
  });
  check('the page is cream paper (#f5efe4) and cards are warm white (#fffcf6)', tok.bg === '#f5efe4' && tok.card === '#fffcf6' && tok.body === 'rgb(245, 239, 228)', JSON.stringify(tok));
  check('the ink is warm brown in three steps', tok.text === '#2b2119' && tok.text2 === '#64564a' && tok.text3 === '#76685b', JSON.stringify(tok));
  check('the one accent is terracotta (#b4532a), with its pressed, tint and ink shades', tok.accent === '#b4532a' && tok.accent2 === '#9e4722' && /^rgba\(180,\s*83,\s*42,\s*0?\.10?\)$/.test(tok.soft) && tok.ink === '#8f3f1e', JSON.stringify(tok));
  check('the phone status bar color is cream', tok.meta === '#f5efe4', tok.meta);
  check('the app is v127 or later', Number(tok.version.slice(1)) >= 127, tok.version);

  // Every pair of ink and ground he reads is 4.5:1 or better
  const cardHex = tok.card, bgHex = tok.bg, insetHex = tok.inset;
  const softOnCard = over(tok.soft, cardHex);
  const pairs = [
    ['main text on a card', tok.text, cardHex], ['main text on the page', tok.text, bgHex],
    ['second text on a card', tok.text2, cardHex], ['second text on the page', tok.text2, bgHex], ['second text on an inset', tok.text2, insetHex],
    ['faint text on a card', tok.text3, cardHex], ['faint text on the page', tok.text3, bgHex],
    ['white on the accent button', '#ffffff', tok.accent], ['white on the pressed accent', '#ffffff', tok.accent2],
    ['accent ink on an accent tint', tok.ink, softOnCard], ['accent as text on a card', tok.accent, cardHex],
    ['white on the danger button', '#ffffff', tok.danger], ['the gap prompt text on the page', '#985808', bgHex]
  ];
  const low = pairs.map(([n, a, b]) => [n, ratio(a, b)]).filter(([, r]) => r < 4.5);
  check('every text color is 4.5:1 or better on the ground it sits on (' + pairs.length + ' pairs)', low.length === 0, JSON.stringify(low));
  check('high priority stays red and reads apart from the accent', tok.prioHigh === '#c8323e' && tok.danger === '#c8323e' && tok.danger !== tok.accent);
  check('category and focus colors are data colors and did not change',
    tok.cats === 'school#3d7bf2,business#2f9e66,routine#169c8a,meals#d99a1e,family#ef6c2b,friends#e0468a,exercise#6fa312,phone#d23e57,rest#8a5ce0,travel#64748b,errands#b8901a,other#6f7380,unknown#a9abb3'
    && tok.focus.includes('"blue":{"hex":"#0a84ff"') && tok.focus.includes('"purple":{"hex":"#8a5ce0"'), tok.cats);

  // No cobalt or cool grey left anywhere, on every tab
  const tabHits = {};
  for (const tab of ['today', 'upcoming', 'calendar', 'history', 'settings']) {
    await page.evaluate(t => { const b = document.querySelector('nav button[data-tab="' + t + '"], [data-tab="' + t + '"]'); if (b) b.click(); }, tab);
    await page.waitForTimeout(350);
    const hits = await page.evaluate(scanPage);
    if (hits.length) tabHits[tab] = hits.slice(0, 4);
  }
  const sheet = await page.evaluate(() => { const m = document.querySelector('.modal-panel'); return m ? getComputedStyle(m).backgroundColor : null; });
  check('pop-up sheets (like the morning check-in) are warm paper, not white', sheet === 'rgba(255, 252, 246, 0.97)', sheet);
  check('no old cobalt or cool grey is left in any rule or on any tab', Object.keys(tabHits).length === 0, JSON.stringify(tabHits));
  await page.evaluate(() => { const b = document.querySelector('[data-tab="today"]'); if (b) b.click(); });
  await page.waitForTimeout(300);
  check('the primary button is terracotta with white text', await page.evaluate(() => {
    const b = document.createElement('button'); b.className = 'btn btn-primary'; b.textContent = 'Save'; document.body.appendChild(b);
    const cs = getComputedStyle(b); const ok = cs.backgroundColor === 'rgb(180, 83, 42)' && cs.color === 'rgb(255, 255, 255)'; b.remove(); return ok;
  }));

  // The installed app: splash and title bar colors, and the icon
  const mf = await page.evaluate(async () => Promise.all(['manifest.json', 'hub.webmanifest'].map(async f => (await fetch(f)).json())));
  check('both install manifests use cream for the splash and title bar', mf.every(m => m.background_color === '#f5efe4' && m.theme_color === '#f5efe4'), JSON.stringify(mf.map(m => [m.background_color, m.theme_color])));
  const icons = await page.evaluate(async () => Promise.all(['icons/icon-192.png', 'icons/icon-512.png'].map(src => new Promise(res => {
    const im = new Image(); im.onload = () => {
      const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d'); x.drawImage(im, 0, 0);
      const d = x.getImageData(0, 0, c.width, c.height).data; let terra = 0, blue = 0, white = 0;
      for (let i = 0; i < d.length; i += 4) { const [r, g, b] = [d[i], d[i + 1], d[i + 2]]; if (r === 180 && g === 83 && b === 42) terra++; if (b > 200 && r < 200) blue++; if (r === 255 && g === 255 && b === 255) white++; }
      res({ terra, blue, white, n: d.length / 4 });
    }; im.src = src + '?v=' + Date.now();
  }))));
  check('the app icon is terracotta with the white mark, no blue left', icons.every(i => i.terra > i.n * 0.5 && i.white > 0 && i.blue === 0), JSON.stringify(icons));
  const sw = await page.evaluate(async () => (await fetch('sw.js')).text());
  check('the offline copy updates to v127 so phones pick the new look up', /const VERSION = 'v12[7-9]'|const VERSION = 'v1[3-9]\d'/.test(sw));

  // The Hub page wears it too
  const hub = await ctx.newPage();
  const hubErrors = [];
  hub.on('pageerror', e => hubErrors.push(String(e)));
  await hub.goto(base + 'hub.html');
  await hub.waitForTimeout(1200);
  const h = await hub.evaluate(() => ({ body: getComputedStyle(document.body).backgroundColor,
    accent: getComputedStyle(document.documentElement).getPropertyValue('--accent').trim().toLowerCase(),
    meta: document.querySelector('meta[name="theme-color"]').content.toLowerCase(),
    glow: getComputedStyle(document.querySelector('.hub') || document.body).getPropertyValue('--n3-glow').trim() }));
  check('the Hub is cream with the terracotta accent and a cream status bar', h.body === 'rgb(245, 239, 228)' && h.accent === '#b4532a' && h.meta === '#f5efe4', JSON.stringify(h));
  const hubHits = await hub.evaluate(scanPage);
  check('no old cobalt or cool grey is left in the Hub', hubHits.length === 0, JSON.stringify(hubHits.slice(0, 5)));
  check('no page errors in the app or the Hub', errors.length === 0 && hubErrors.length === 0, JSON.stringify(errors.concat(hubErrors)));

  if (process.env.SHOTS) {
    await page.screenshot({ path: process.env.SHOTS + '/checkin.png' });
    await page.evaluate(() => document.querySelectorAll('.modal.open').forEach(m => m.classList.remove('open')));
    for (const [tab, name] of [['today', 'today'], ['upcoming', 'upcoming'], ['calendar', 'calendar'], ['settings', 'settings']]) {
      await page.evaluate(t => { const b = document.querySelector('[data-tab="' + t + '"]'); if (b) b.click(); }, tab);
      await page.waitForTimeout(400);
      await page.screenshot({ path: process.env.SHOTS + '/' + name + '.png' });
    }
    await hub.screenshot({ path: process.env.SHOTS + '/hub.png' });
  }
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
