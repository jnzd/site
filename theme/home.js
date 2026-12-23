// The poster on the landing page. Rows are people, columns are days, and some
// days have a marketing email. A bar runs through the days on which someone is
// opted in. The rule chosen on the page judges each email from the bars and the
// earlier emails; nothing about the verdicts is drawn by hand. A click on a day
// switches that person from that day on, until their next change.
(() => {
  const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
  const poster = $('.poster'), cv = poster.querySelector('canvas'), ctx = cv.getContext('2d');
  const plot = $('.plot'), readout = $('.readout'), reset = $('.reset'), hint = $('.hint'), tap = $('.tap');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const WEEK = 7, MAXC = 14;

  /* ---- The log ---- */
  // Two weeks from a Monday, one character a day; phones show the first ten days.
  // m: an email. The changes: g opts in, w opts out, before that day's email.
  const NAMES = ['Alice', 'Bob', 'Carol', 'Dave', 'Eve'];
  const DAYS = [
    'g...m..mw.m..m',
    '.m.g..m..m....',
    'g.m..w.m..g..m',
    '..m..g.m.m..m.',
    '.m..m...m..m..', // never opts in: the page suggests a click on the first day
  ];
  const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const dayName = (c) => (c < 7 ? '' : 'the second ') + WEEKDAYS[c % 7];
  const START = { r: 4, c: 0 };
  const id = (r, c) => r * MAXC + c;
  const emails = [], original = new Map();
  DAYS.forEach((row, r) => [...row].forEach((k, c) => { if (k === 'm') emails.push({ r, c }); else if (k !== '.') original.set(id(r, c), k); }));
  const log = new Map(original); // the changes, by day

  /* ---- The rules: 0 all, 1 opt-in, 2 opt-in and at most one a week ---- */
  // NOT opts_out SINCE opts_in, for one person at one day: the later of the two decides.
  function optedIn(r, day, changes = log) {
    let c = day;
    while (c >= 0 && !changes.has(id(r, c))) c--;
    if (c < 0) return { ok: false, why: 'hasn’t opted in' };
    const ok = changes.get(id(r, c)) === 'g';
    return { ok, why: `opted ${ok ? 'in' : 'out'} on ${dayName(c)}` };
  }
  // The last day that a click on this day would switch.
  function until({ r, c }) {
    const { ok } = optedIn(r, c);
    while (c + 1 < C && !(log.has(id(r, c + 1)) && optedIn(r, c + 1).ok !== ok)) c++;
    return c;
  }

  let R = NAMES.length, C = 0, P = 0, X = 0, Y = 0, W = 0, H = 0, names = 0, rule = 0;
  let verdict = new Map(), spans = [], rem = 1;

  function judge() {
    verdict = new Map(); spans = [];
    for (let r = 0; r < R; r++) {
      for (let c = 0, s = -1; c <= C; c++) {
        const ok = c < C && optedIn(r, c).ok;
        if (s >= 0 && !ok) { spans.push([r, s, c - 1]); s = -1; }
        if (ok && s < 0) s = c;
      }
      let sent = -Infinity; // the last email this person received
      for (const e of emails) if (e.r === r && e.c < C) {
        let v = rule ? optedIn(r, e.c) : { ok: true, why: '' };
        if (rule === 2 && v.ok) { if (e.c - sent < WEEK) v = { ok: false, why: `already got one on ${dayName(sent)}` }; else sent = e.c; }
        verdict.set(e, v);
      }
    }
  }

  /* ---- Drawing: each email is a sprite; a blocked email shrinks away and leaves its outline ---- */
  const col = {}, sans = getComputedStyle(document.body).fontFamily;
  const sprites = new Map(); // email -> sprite
  // hover: the day under the mouse; sel: the day that has the keyboard focus.
  let intro = 0, raf = 0, hover = null, sel = null, touched = false;
  // A copy of the marks at rest, made when something is first pointed at, so that
  // moving the outline redraws one image, not every mark.
  const still = document.createElement('canvas'), stillCtx = still.getContext('2d');
  let resting = false;

  const forced = matchMedia('(forced-colors: active)');
  function colours() {
    const s = getComputedStyle(document.documentElement);
    if (forced.matches) { // the visitor's own colours
      const b = getComputedStyle(document.body), rgb = (c) => c.match(/[\d.]+/g).slice(0, 3).map(Number);
      col.strong = col.muted = col.accent = col.sand = rgb(b.color); col.bg = rgb(b.backgroundColor);
      return;
    }
    for (const k of ['strong', 'muted', 'accent', 'sand', 'bg']) {
      const h = s.getPropertyValue('--' + k).trim().slice(1);
      col[k] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
    }
  }
  const css = (a, b = a, t = 0) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join()})`;
  const cx = (c) => X + (c + 0.5) * P, cy = (r) => Y + (r + 0.5) * P;

  const SLIDE = 320; // ms a bar takes to grow or shrink
  let slide = null; // the days a to b of row r being switched, on or off

  // s half size; h how vermilion. Emails change as the end of the bar passes them.
  function layout(sweep) {
    judge();
    const now = performance.now();
    for (const [e, v] of verdict) {
      const to = v.ok ? { s: P * 0.29, h: 0 } : { s: 0, h: 1 };
      let s = sprites.get(e);
      if (!s) sprites.set(e, s = { cur: { s: 0, h: 0 } });
      Object.assign(s, { from: { ...s.cur }, to, t0: now + (sweep ? (e.c / C) * 600 : slide?.r === e.r && e.c >= slide.a && e.c <= slide.b ? passed(e.c) * SLIDE : 0), done: false });
    }
    say(); resting = false; kick();
  }

  // When the end of the bar passes a day, from 0 to 1: it grows to the right and shrinks back.
  const passed = (c) => (slide.on ? c - slide.a : slide.b - c) / (slide.b - slide.a + 1);

  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  function kick() { if (!raf) raf = requestAnimationFrame(frame); }
  function frame(now) {
    raf = 0; let busy = false;
    for (const s of sprites.values()) {
      if (s.done) continue;
      const t = calm.matches ? 1 : Math.min(1, Math.max(0, (now - s.t0) / 260)), u = ease(t);
      for (const p in s.to) s.cur[p] = s.from[p] + (s.to[p] - s.from[p]) * u;
      if (t < 1) busy = true; else s.done = true;
    }
    if (slide) {
      const t = calm.matches ? 1 : (now - slide.t0) / SLIDE;
      if (t < 1) { slide.t = Math.max(0, t); busy = true; } else slide = null;
    }
    draw(busy); if (busy) kick();
  }

  // The envelope, like the one in the legend (lib/home.mjs).
  const line = (points) => { ctx.beginPath(); points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); };
  function envelope(x, y, s) { const h = s * 0.72; ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x - s, y - h, 2 * s, 2 * h, s * 0.16); else ctx.rect(x - s, y - h, 2 * s, 2 * h); }
  const flap = (x, y, s) => line([[x - s * 0.88, y - s * 0.52], [x, y + s * 0.14], [x + s * 0.88, y - s * 0.52]]);
  function mail(x, y, s, colour) {
    if (s <= 0.5) return;
    ctx.lineCap = ctx.lineJoin = 'round'; ctx.fillStyle = colour;
    envelope(x, y, s); ctx.fill(); ctx.strokeStyle = css(col.bg); ctx.lineWidth = Math.max(1.3, s * 0.13); flap(x, y, s);
  }
  // A bar through the days a to b of a row.
  function bar(r, a, b, h) {
    ctx.beginPath(); ctx.arc(cx(a), cy(r), h, Math.PI / 2, Math.PI * 1.5); ctx.arc(cx(b), cy(r), h, -Math.PI / 2, Math.PI / 2); ctx.closePath();
  }

  function draw(busy) {
    const d = cv.width / W;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height);
    if (resting) ctx.drawImage(still, 0, 0);
    ctx.setTransform(d, 0, 0, d, 0, 0);
    if (!resting) {
      drawField();
      if (hover && !busy) { still.width = cv.width; still.height = cv.height; stillCtx.drawImage(cv, 0, 0); resting = true; }
    }
    // A ring on the day being pointed at, and on the one with the focus.
    const marked = [sel, hover].filter(Boolean);
    ctx.textBaseline = 'middle';
    for (let r = 0; r < R; r++) {
      const on = marked.some((m) => m.r === r);
      ctx.font = `${on ? 600 : 400} ${Math.max(15, Math.min(15 * rem, P * 0.9), Math.min(22, P * 0.34))}px ${sans}`;
      ctx.fillStyle = css(on ? col.strong : col.muted); ctx.fillText(NAMES[r], X - names, cy(r) + 1);
    }
    for (const at of marked) {
      // The focus is a vermilion ring, as on the rest of the page.
      ctx.strokeStyle = css(at === sel ? col.accent : col.strong); ctx.lineWidth = at === sel ? 3 : 1.5;
      bar(at.r, at.c, at.c, P * 0.46); ctx.stroke();
    }
  }

  // The bars, with the one that is growing or shrinking as far as it has come.
  function sliding() {
    if (!slide) return spans;
    const { r, a, b, on, t } = slide, end = a - 1 + (b - a + 1) * (on ? t : 1 - t);
    const inside = (c) => c >= a && c <= b, opted = (c) => c >= 0 && c < C && !inside(c) && optedIn(r, c).ok;
    const bars = spans.filter((s) => s[0] !== r);
    for (let c = 0, s = -1; c <= C; c++) {
      if (s >= 0 && !opted(c)) { bars.push([r, s, c === a ? end : c - 1]); s = -1; }
      if (opted(c) && s < 0) s = c;
    }
    // It starts from nothing where the day before is not opted in.
    if (!opted(a - 1)) bars.push([r, a, Math.max(a, end), Math.min(1, end - a + 1)]);
    return bars;
  }

  function drawField() {
    const strong = css(col.strong), accent = css(col.accent);
    // One disc a day; while someone is opted in, a bar runs through the days.
    const h = P * 0.42;
    ctx.fillStyle = css(col.bg, col.strong, 0.07);
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) { bar(r, c, c, h); ctx.fill(); }
    // The outlines come first, so that bars that touch become one.
    const w = Math.max(1.2, P / 40), bars = sliding();
    ctx.fillStyle = css(col.bg, col.sand, 0.26); ctx.strokeStyle = css(col.bg, col.sand, 0.8); ctx.lineWidth = 2 * w;
    for (const [r, a, b, size = 1] of bars) { bar(r, a, b, (h - w / 2) * size); ctx.stroke(); }
    for (const [r, a, b, size = 1] of bars) { bar(r, a, b, (h - w / 2) * size); ctx.fill(); }
    ctx.lineWidth = Math.max(1.4, P / 30); ctx.strokeStyle = accent;
    ctx.lineJoin = 'round';
    for (const [e, v] of verdict) if (!v.ok) { const s = P * 0.27; envelope(cx(e.c), cy(e.r), s); ctx.stroke(); flap(cx(e.c), cy(e.r), s); }
    for (const [e, { cur }] of sprites) {
      mail(cx(e.c), cy(e.r), cur.s, cur.h === 0 ? strong : cur.h === 1 ? accent : css(col.strong, col.accent, cur.h));
    }
  }

  /* ---- Words: the counts, and for screen readers what is on a day ---- */
  const bad = () => [...verdict.values()].filter((v) => !v.ok).length;
  function describe({ r, c }) {
    const e = emails.find((m) => m.r === r && m.c === c), v = verdict.get(e), { ok } = optedIn(r, c);
    const email = v ? `, email ${v.ok ? 'sent' : `blocked${rule === 2 && ok ? `, ${v.why}` : ''}`}` : '';
    return `${NAMES[r]}, ${dayName(c)}: ${ok ? '' : 'not '}opted in${email}. Opt ${ok ? 'out' : 'in'} from here`;
  }
  const counts = () => `${verdict.size - bad()} sent, ${bad()} blocked.`;
  function say() {
    const b = bad();
    $('.sent').textContent = verdict.size - b; $('.blocked').textContent = b;
    const same = NAMES.every((_, r) => WEEKDAYS.concat(WEEKDAYS).every((_, c) => optedIn(r, c).ok === optedIn(r, c, original).ok));
    reset.hidden = same; showHint();
    for (const b of cells) b.setAttribute('aria-label', describe(place(b)));
  }

  // The hint for the keys, in the place of the reset button.
  const showHint = () => { hint.hidden = !sel || !reset.hidden; };
  // A hand taps on a day until the visitor has found the grid.
  const found = () => { tap.hidden = touched = true; };

  /* ---- The days as buttons: nothing to see, but they take clicks, keys and screen readers ---- */
  let cells = []; // row by row
  const place = (b) => { const i = cells.indexOf(b); return { r: Math.floor(i / C), c: i % C }; };
  const button = ({ r, c }) => cells[r * C + c];
  const make = (role, parent) => { const e = document.createElement('div'); e.setAttribute('role', role); return parent.appendChild(e); };
  function buildCells() {
    plot.textContent = ''; cells = []; sel = null;
    for (let r = 0; r < R; r++) {
      const row = make('row', plot);
      row.setAttribute('aria-label', NAMES[r]);
      for (let c = 0; c < C; c++) {
        const b = document.createElement('button');
        b.type = 'button'; b.tabIndex = -1;
        make('gridcell', row).append(b); cells.push(b);
      }
    }
    button(START).tabIndex = 0;
  }

  /* ---- Controls ---- */
  function setRule(n, sweep = true) {
    rule = n;
    $$('[name=rule]').forEach((i) => { i.checked = +i.value === n; });
    layout(sweep);
  }
  $$('[name=rule]').forEach((i) => i.addEventListener('change', () => { clearTimeout(intro); setRule(+i.value); readout.textContent = counts(); }));

  function act({ r, c }) {
    const { ok } = optedIn(r, c), k = id(r, c);
    slide = { r, a: c, b: until({ r, c }), on: !ok, t0: performance.now(), t: 0 };
    found();
    // Taking back a change brings back what was there before it.
    if (log.has(k) && optedIn(r, c - 1).ok !== ok) log.delete(k); else log.set(k, ok ? 'w' : 'g');
    layout(false);
    readout.textContent = `${NAMES[r]} is ${ok ? 'not ' : ''}opted in from ${dayName(c)}. ${counts()}`;
  }
  reset.addEventListener('click', () => {
    slide = null;
    log.clear(); for (const [k, e] of original) log.set(k, e);
    layout(false); readout.textContent = `Reset. ${counts()}`;
    cells.find((b) => b.tabIndex === 0).focus({ preventScroll: true });
  });

  const cellAt = (ev) => {
    const o = poster.getBoundingClientRect(), c = Math.floor((ev.clientX - o.left - X) / P), r = Math.floor((ev.clientY - o.top - Y) / P);
    return r >= 0 && r < R && c >= 0 && c < C ? { r, c } : null;
  };
  plot.addEventListener('click', (ev) => { const b = ev.target.closest('button'); if (b) act(place(b)); });
  plot.addEventListener('pointermove', (ev) => {
    if (ev.pointerType !== 'mouse') return;
    const cell = cellAt(ev);
    if (cell?.r !== hover?.r || cell?.c !== hover?.c) { hover = cell; if (cell) found(); kick(); }
  });
  plot.addEventListener('pointerleave', () => { if (hover) { hover = null; kick(); } });
  // Tab reaches one day, the arrow keys the others.
  plot.addEventListener('keydown', (ev) => {
    const b = ev.target.closest('button');
    if (!b || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    const { r, c } = place(b);
    const to = { ArrowLeft: [r, c - 1], ArrowRight: [r, c + 1], ArrowUp: [r - 1, c], ArrowDown: [r + 1, c], Home: [r, 0], End: [r, C - 1] }[ev.key];
    if (!to) return;
    ev.preventDefault();
    button({ r: Math.min(R - 1, Math.max(0, to[0])), c: Math.min(C - 1, Math.max(0, to[1])) }).focus();
  });
  plot.addEventListener('focusin', (ev) => {
    for (const b of cells) b.tabIndex = b === ev.target ? 0 : -1;
    sel = ev.target.matches(':focus-visible') ? place(ev.target) : null;
    if (sel) found();
    showHint(); kick();
  });
  plot.addEventListener('focusout', () => { sel = null; showHint(); kick(); });

  /* ---- Size and theme ---- */
  function size() {
    const o = poster.getBoundingClientRect(), b = plot.getBoundingClientRect();
    if (!b.height) return; // hidden on paper
    if (o.width === W && o.height === H && b.height === plot.h) return;
    W = o.width; H = o.height; plot.h = b.height;
    const d = Math.min(2, devicePixelRatio || 1); cv.width = Math.round(W * d); cv.height = Math.round(H * d); resting = false;
    names = parseFloat(getComputedStyle(plot).paddingLeft); C = matchMedia('(min-width: 40rem)').matches ? MAXC : 10;
    rem = parseFloat(getComputedStyle(document.documentElement).fontSize) / 16;
    if (cells.length !== R * C) buildCells();
    P = Math.min((b.width - names) / C, b.height / R);
    X = b.left - o.left + names; Y = b.top - o.top;
    plot.style.setProperty('--p', `${P}px`);
    tap.style.cssText = `left: ${X + START.c * P}px; top: ${Y + START.r * P}px; width: ${P}px; height: ${P}px;`;
    tap.hidden = touched;
    hover = slide = null;
    $('.days').style.setProperty('--p', `${P}px`);
    sprites.clear(); setRule(rule, false);
    for (const s of sprites.values()) s.cur = { ...s.to }, s.done = true;
    draw(true);
  }
  const recolour = () => { colours(); resting = false; draw(raf !== 0); };
  const first = +($('[name=rule]:checked')?.value ?? 1);
  colours(); size();
  new ResizeObserver(size).observe(poster);
  document.fonts?.ready.then(draw);
  new MutationObserver(recolour).observe(document.documentElement, { attributeFilter: ['data-theme'] });
  for (const m of [matchMedia('(prefers-color-scheme: light)'), forced]) m.addEventListener('change', recolour);
  // Start with every email in place, then let the first rule run over the days once.
  $$('[name=rule]').forEach((i) => { i.checked = +i.value === first; });
  if (calm.matches) setRule(first); else intro = setTimeout(() => setRule(first), 650);
})();
