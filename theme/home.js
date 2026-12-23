// The poster on the landing page. Every cell holds at most one event: a
// marketing email (m), an opt-in (g) or an opt-out (w). Rows are people, columns
// are days. The rule chosen on the page judges each email from the events in its
// row; nothing about the verdicts is drawn by hand. A click on an empty day opts
// that person in or out, a click on an opt-in or opt-out removes it. The emails stay.
(() => {
  const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
  const poster = $('.poster'), cv = poster.querySelector('canvas'), ctx = cv.getContext('2d');
  const plot = $('.plot'), readout = $('.readout'), reset = $('.reset'), hint = $('.hint'), tap = $('.tap');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const WEEK = 7, MAXC = 14;

  /* ---- The log ---- */
  // Two weeks from a Monday, one character a day; phones show the first ten days.
  const NAMES = ['Alice', 'Bob', 'Carol', 'Dave', 'Eve'];
  const DAYS = [
    'g...m..mw.m..m',
    '.m.g..m..m....',
    'g.m..w.m..g..m',
    '..m..g.m.m..m.',
    '.m..m...m..m..', // never opts in: the page suggests a click on day 1
  ];
  const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const dayName = (c) => (c < 7 ? '' : 'the second ') + WEEKDAYS[c % 7];
  const START = { r: 4, c: 0 };
  const log = new Map();
  const id = (r, c) => r * MAXC + c;
  const put = (r, c, k) => log.set(id(r, c), { r, c, k });
  DAYS.forEach((row, r) => [...row].forEach((k, c) => { if (k !== '.') put(r, c, k); }));
  const original = new Map(log);

  /* ---- The rules: 0 all, 1 opt-in, 2 opt-in and at most one a week ---- */
  // NOT opts_out SINCE opts_in, for one person at one day: the later of the two decides.
  function optedIn(row, day) {
    let last = null;
    for (const e of row) if (e.c <= day && e.k !== 'm') last = e;
    if (!last) return { ok: false, why: 'hasn’t opted in' };
    return { ok: last.k === 'g', why: `opted ${last.k === 'g' ? 'in' : 'out'} on ${dayName(last.c)}` };
  }

  let R = NAMES.length, C = 0, P = 0, X = 0, Y = 0, W = 0, H = 0, names = 0, rule = 0;
  let rows = [], verdict = new Map(), spans = [], rem = 1;

  function judge() {
    rows = Array.from({ length: R }, () => []);
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) { const e = log.get(id(r, c)); if (e) rows[r].push(e); }
    verdict = new Map(); spans = [];
    rows.forEach((row, r) => {
      for (let c = 0, s = -1; c <= C; c++) {
        const ok = c < C && optedIn(row, c).ok;
        if (s >= 0 && !ok) { spans.push([r, s, c - 1]); s = -1; }
        if (ok && s < 0) s = c;
      }
      let sent = -Infinity; // the last email this person received
      for (const e of row) if (e.k === 'm') {
        let v = rule ? optedIn(row, e.c) : { ok: true, why: '' };
        if (rule === 2 && v.ok) { if (e.c - sent < WEEK) v = { ok: false, why: `already got one on ${dayName(sent)}` }; else sent = e.c; }
        verdict.set(e, v);
      }
    });
  }

  /* ---- Drawing: each event is a sprite; a blocked email shrinks away and leaves its outline ---- */
  const col = {}, sans = getComputedStyle(document.body).fontFamily;
  const sprites = new Map(); // event -> sprite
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
      col.strong = col.muted = col.accent = rgb(b.color); col.bg = rgb(b.backgroundColor);
      return;
    }
    for (const k of ['strong', 'muted', 'accent', 'bg']) {
      const h = s.getPropertyValue('--' + k).trim().slice(1);
      col[k] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
    }
  }
  const css = (a, b = a, t = 0) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join()})`;
  const cx = (c) => X + (c + 0.5) * P, cy = (r) => Y + (r + 0.5) * P;

  // s half size; h how vermilion.
  function layout(sweep) {
    judge();
    for (const s of sprites.values()) s.alive = false;
    for (const e of rows.flat()) {
      const v = verdict.get(e), to = v && !v.ok ? { s: 0, h: 1 } : { s: P * (e.k === 'm' ? 0.29 : 0.24), h: 0 };
      let s = sprites.get(e);
      if (!s) sprites.set(e, s = { cur: { s: 0, h: 0 } });
      Object.assign(s, { from: { ...s.cur }, to, t0: performance.now() + (sweep ? (e.c / C) * 600 : 0), alive: true, done: false });
    }
    for (const [k, s] of sprites) if (!s.alive) sprites.delete(k);
    say(); resting = false; kick();
  }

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
    draw(busy); if (busy) kick();
  }

  // The icons of the grid, like the ones in the legend (lib/home.mjs).
  const line = (points) => { ctx.beginPath(); points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); };
  function envelope(x, y, s) { const h = s * 0.72; ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x - s, y - h, 2 * s, 2 * h, s * 0.16); else ctx.rect(x - s, y - h, 2 * s, 2 * h); }
  const flap = (x, y, s) => line([[x - s * 0.88, y - s * 0.52], [x, y + s * 0.14], [x + s * 0.88, y - s * 0.52]]);
  function mark(k, x, y, s, colour) {
    if (s <= 0.5) return;
    ctx.lineCap = ctx.lineJoin = 'round'; ctx.strokeStyle = ctx.fillStyle = colour;
    if (k === 'm') { envelope(x, y, s); ctx.fill(); ctx.strokeStyle = css(col.bg); ctx.lineWidth = Math.max(1.3, s * 0.13); flap(x, y, s); return; }
    ctx.lineWidth = Math.max(2, s * 0.32);
    if (k === 'g') line([[x - s * 0.8, y + s * 0.08], [x - s * 0.22, y + s * 0.62], [x + s * 0.82, y - s * 0.6]]);
    else { const a = s * 0.62; line([[x - a, y - a], [x + a, y + a]]); line([[x + a, y - a], [x - a, y + a]]); }
  }

  const isEmail = ({ r, c }) => log.get(id(r, c))?.k === 'm';
  // What a click on this day would add: null where something is already there.
  const next = ({ r, c }) => (log.has(id(r, c)) ? null : optedIn(rows[r], c).ok ? 'w' : 'g');

  function draw(busy) {
    const d = cv.width / W;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height);
    if (resting) ctx.drawImage(still, 0, 0);
    ctx.setTransform(d, 0, 0, d, 0, 0);
    if (!resting) {
      drawField();
      if (hover && !busy) { still.width = cv.width; still.height = cv.height; stillCtx.drawImage(cv, 0, 0); resting = true; }
    }
    // The day being pointed at, and the one with the focus, show what a click adds.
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
      ctx.beginPath(); ctx.arc(cx(at.c), cy(at.r), P * 0.46, 0, 7); ctx.stroke();
      const k = next(at);
      if (k) mark(k, cx(at.c), cy(at.r), P * 0.2, css(col.bg, col.strong, 0.55));
    }
  }

  function drawField() {
    const strong = css(col.strong), accent = css(col.accent);
    // One disc a day; while someone is opted in, a band runs through the days.
    const dot = (x, y, r) => { ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); }, h = P * 0.42;
    ctx.fillStyle = css(col.bg, col.strong, 0.07);
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) dot(cx(c), cy(r), h);
    ctx.fillStyle = css(col.bg, col.strong, 0.17);
    for (const [r, a, b] of spans) {
      ctx.beginPath(); ctx.arc(cx(a), cy(r), h, Math.PI / 2, Math.PI * 1.5); ctx.arc(cx(b), cy(r), h, -Math.PI / 2, Math.PI / 2); ctx.fill();
    }
    ctx.fillStyle = css(col.bg, col.strong, 0.4);
    for (const [r, a, b] of spans) for (let c = a; c <= b; c++) if (!log.has(id(r, c))) dot(cx(c), cy(r), Math.max(1, P / 36));
    ctx.lineWidth = Math.max(1.4, P / 30); ctx.strokeStyle = accent;
    ctx.lineJoin = 'round';
    for (const [e, v] of verdict) if (!v.ok) { const s = P * 0.27; envelope(cx(e.c), cy(e.r), s); ctx.stroke(); flap(cx(e.c), cy(e.r), s); }
    for (const [e, { cur }] of sprites) {
      mark(e.k, cx(e.c), cy(e.r), cur.s, cur.h === 0 ? strong : cur.h === 1 ? accent : css(col.strong, col.accent, cur.h));
    }
  }

  /* ---- Words: the counts, and for screen readers what is on a day ---- */
  const bad = () => [...verdict.values()].filter((v) => !v.ok).length;
  function describe({ r, c }) {
    const e = log.get(id(r, c)), day = `${NAMES[r]}, ${dayName(c)}: `, k = next({ r, c });
    if (k) return `${day}empty. Opt ${k === 'g' ? 'in' : 'out'}`;
    if (e.k !== 'm') return `${day}opted ${e.k === 'g' ? 'in' : 'out'}. Remove`;
    const v = verdict.get(e);
    return `${day}email ${v.ok ? 'sent' : `blocked, ${v.why}`}`;
  }
  const counts = () => `${verdict.size - bad()} sent, ${bad()} blocked.`;
  function say() {
    const b = bad();
    $('.sent').textContent = verdict.size - b; $('.blocked').textContent = b;
    const same = log.size === original.size && [...log].every(([k, v]) => original.get(k) === v);
    reset.hidden = same; showHint();
    cells.forEach((b, i) => {
      const at = { r: Math.floor(i / C), c: i % C };
      b.setAttribute('aria-label', describe(at)); b.setAttribute('aria-disabled', isEmail(at));
    });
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
    if (isEmail({ r, c })) return;
    const k = next({ r, c });
    found();
    if (k) put(r, c, k); else log.delete(id(r, c));
    layout(false);
    readout.textContent = `${k ? `${NAMES[r]} opted ${k === 'g' ? 'in' : 'out'} on ${dayName(c)}` : `${NAMES[r]}, ${dayName(c)} is now empty`}. ${counts()}`;
  }
  reset.addEventListener('click', () => {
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
    let cell = cellAt(ev);
    if (cell && isEmail(cell)) cell = null;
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
    hover = null;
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
