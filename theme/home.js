// The poster on the landing page. Every cell holds at most one event: a
// marketing email (m), an opt-in (g) or an opt-out (w). Rows are people, columns
// are days. The rule chosen on the page judges each email from the events in its
// row; nothing about the verdicts is drawn by hand. The visitor picks a cell, and
// the buttons under the grid change what happens there.
(() => {
  const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
  const poster = $('.poster'), cv = poster.querySelector('canvas'), ctx = cv.getContext('2d');
  const plot = $('.plot'), bar = $('.bar'), readout = $('.readout'), tally = $('.tally'), when = $('.when'), reset = $('.reset');
  const [optButton, mailButton] = $$('.act');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const WINDOW = 7, WEEK = 7, MAXC = 14;

  /* ---- The log ---- */
  // Two weeks, one character a day; phones show the first ten days.
  const NAMES = ['Ana', 'Ben', 'Cleo', 'Dan', 'Eva'];
  const DAYS = [
    'g...m..mw.m..m',
    '.m.g..m..m....',
    'g.m..w.m..g..m',
    '..m..g.m.m..m.',
    '.m..m...m..m..', // never opts in; the last row, next to the buttons
  ];
  const log = new Map();
  const id = (r, c) => r * MAXC + c;
  const put = (r, c, k) => log.set(id(r, c), { r, c, k });
  DAYS.forEach((row, r) => [...row].forEach((k, c) => { if (k !== '.') put(r, c, k); }));

  const original = new Map(log);

  /* ---- The rules ---- */
  // (NOT opts_out) SINCE[0,w) opts_in, for one person at one day: the latest of
  // the two events decides, and it has to be recent enough.
  function optedIn(row, day, w) {
    let last = null;
    for (const e of row) if (e.c <= day && (e.k === 'g' || e.k === 'w')) last = e;
    if (!last) return { ok: false, why: 'hasn’t opted in' };
    if (last.k === 'w') return { ok: false, why: `opted out on day ${last.c + 1}` };
    if (day - last.c >= w) return { ok: false, why: `opted in on day ${last.c + 1}, which is too long ago` };
    return { ok: true, why: `opted in on day ${last.c + 1}` };
  }
  // The part of the past the new policy can still depend on: opt-ins and opt-outs
  // whose age on the first new day is within the window.
  const needed = (e, at) => e.c < at && e.c > at - WINDOW && (e.k === 'g' || e.k === 'w');

  let R = 0, C = 0, P = 0, X = 0, Y = 0, W = 0, H = 0, names = 0, rule = 0, at = 18;
  let rows = [], state = [], verdict = new Map(), spans = [], fragment = [], past = 0;

  function judge() {
    rows = Array.from({ length: R }, () => []);
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) { const e = log.get(id(r, c)); if (e) rows[r].push(e); }
    verdict = new Map(); spans = []; fragment = []; past = 0;
    rows.forEach((row, r) => {
      // After a change the new monitor sees only the fragment and what follows.
      const kept = rule === 3 ? row.filter((e) => e.c >= at || needed(e, at)) : row;
      if (rule === 3) { past += row.filter((e) => e.c < at).length; fragment.push(...row.filter((e) => needed(e, at))); }
      const holds = (c) => {
        const fresh = rule === 3 && c >= at;
        return optedIn(fresh ? kept : row, c, fresh ? WINDOW : Infinity);
      };
      state[r] = holds;
      if (rule) for (let c = 0, s = -1; c <= C; c++) {
        const ok = c < C && holds(c).ok, cut = rule === 3 && c === at;
        if (s >= 0 && (!ok || cut)) { spans.push([r, s, c - 1, rule === 3 && s < at]); s = -1; }
        if (ok && s < 0) s = c;
      }
      let sent = -Infinity; // the last marketing email this person received
      for (const e of row) if (e.k === 'm') {
        let v = rule ? holds(e.c) : { ok: true };
        if (rule === 2 && v.ok) { if (e.c - sent < WEEK) v = { ok: false, why: `already got one on day ${sent + 1}` }; else sent = e.c; }
        verdict.set(e, v);
      }
    });
    fragment.sort((a, b) => a.c - b.c || a.r - b.r);
  }

  /* ---- Drawing: each event is a sprite that eases to where its verdict puts it ---- */
  const col = {}, sans = getComputedStyle(document.body).fontFamily;
  const sprites = new Map(); // event -> sprite; copies of re-read events use the key 'copy:id'
  let intro = 0, raf = 0, lineA = 0, hover = null, sel = null, picked = false;
  // A copy of the marks at rest, made when something is first pointed at, so that
  // moving the outline redraws one image, not every mark.
  const still = document.createElement('canvas'), stillCtx = still.getContext('2d');
  let resting = false;

  function colours() {
    const s = getComputedStyle(document.documentElement);
    for (const k of ['strong', 'muted', 'faint', 'accent', 'bg']) {
      const h = s.getPropertyValue('--' + k).trim().slice(1);
      col[k] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
    }
  }
  const css = (a, b = a, t = 0) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join()})`;
  const cx = (c) => X + (c + 0.5) * P, cy = (r) => Y + (r + 0.5) * P;

  function aim(key, e, to, delay, from) {
    let s = sprites.get(key);
    if (!s) { s = { e, cur: { ...(from || to) } }; sprites.set(key, s); }
    s.e = e; s.from = { ...s.cur }; s.to = to; s.t0 = performance.now() + delay; s.alive = true; s.done = false;
    s.moved = Math.hypot(to.x - s.from.x, to.y - s.from.y) > 1;
    if (calm.matches) s.cur = { ...to };
  }

  // x,y position; s half size; h how vermilion; a opacity.
  function layout(sweep) {
    judge();
    const pile = rule === 3 ? fragment : rule ? [...verdict].filter(([, v]) => !v.ok).map(([e]) => e).sort((a, b) => a.c - b.c || a.r - b.r) : [];
    const box = bar.getBoundingClientRect(), top = box.top - poster.getBoundingClientRect().top, bh = box.height, left = tally.getBoundingClientRect().left - box.left;
    let n = 1; while (Math.floor((W - left) / (bh / n)) * n < pile.length) n++;
    const q = bh / n, spot = new Map(pile.map((e, i) => [e, { x: left + (Math.floor(i / n) + (rule === 3 ? 0.27 : 0.4)) * q, y: top + (i % n + 0.5) * q, s: q * (rule === 3 ? 0.27 : 0.4), a: 1 }]));
    for (const s of sprites.values()) s.alive = false;
    const wait = (c) => (sweep ? (rule === 3 ? 0 : (c / C) * 600) : 0);
    for (const row of rows) for (const e of row) {
      const home = { x: cx(e.c), y: cy(e.r), s: e.k === 'm' ? P * 0.31 : P * 0.27, h: 0, a: 1 };
      const v = verdict.get(e), stopped = v && !v.ok;
      if (stopped && rule !== 3) aim(e, e, { ...spot.get(e), h: 1 }, wait(e.c), { ...home, s: 0 });
      else {
        const to = { ...home, h: stopped ? 1 : 0 };
        if (rule === 3 && e.c < at && !needed(e, at)) to.a = 0.2;
        aim(e, e, to, wait(e.c), { ...home, s: 0 });
      }
      if (rule === 3 && needed(e, at)) aim('copy:' + id(e.r, e.c), e, { ...spot.get(e), h: 0 }, sweep ? 250 + (e.c - at + WINDOW) * 35 : 0, { ...home, a: 0 });
    }
    for (const [k, s] of sprites) if (!s.alive) {
      if (typeof k === 'string') { aim(k, s.e, { x: cx(s.e.c), y: cy(s.e.r), s: P * 0.27, h: 0, a: 0 }, 0); s.dead = true; } else sprites.delete(k);
    } else s.dead = false;
    say(); resting = false; kick();
  }

  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  function kick() { if (!raf) raf = requestAnimationFrame(frame); }
  function frame(now) {
    raf = 0; let busy = false;
    for (const [k, s] of sprites) {
      if (s.done) continue;
      const t = calm.matches ? 1 : Math.min(1, Math.max(0, (now - s.t0) / (s.moved ? 620 : 260))), u = ease(t);
      for (const p in s.to) s.cur[p] = s.from[p] + (s.to[p] - s.from[p]) * u;
      if (t < 1) busy = true; else { s.done = true; if (s.dead) sprites.delete(k); }
    }
    const want = rule ? 1 : 0; lineA = calm.matches ? want : lineA + (want - lineA) * 0.12;
    if (Math.abs(lineA - want) > 0.01) busy = true; else lineA = want;
    draw(busy); if (busy) kick();
  }

  function mark(k, p) {
    const { x, y, s } = p; if (s <= 0) return;
    if (k === 'g' || k === 'w') {
      const w = Math.max(1.6, s * 0.36);
      ctx.fillRect(x - s, y - w / 2, 2 * s, w); if (k === 'g') ctx.fillRect(x - w / 2, y - s, w, 2 * s);
    } else { ctx.beginPath(); ctx.arc(x, y, s, 0, 7); ctx.fill(); }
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
    // whose row it is
    ctx.textBaseline = 'middle';
    for (let r = 0; r < R; r++) {
      const on = sel && sel.r === r;
      ctx.font = `${on ? 600 : 400} ${Math.min(22, Math.max(15, P * 0.34))}px ${sans}`;
      ctx.fillStyle = css(on ? col.strong : col.muted); ctx.fillText(NAMES[r], X - names, cy(r) + 1);
    }
    ctx.strokeStyle = css(col.strong);
    const ring = ({ r, c }, w) => { ctx.lineWidth = w; ctx.beginPath(); ctx.arc(cx(c), cy(r), P * 0.46, 0, 7); ctx.stroke(); };
    if (hover) ring(hover, 1);
    if (sel) ring(sel, 2);
  }

  function drawField() {
    const strong = css(col.strong), accent = css(col.accent);
    // One disc a day; while the opt-in holds, a band runs through the days.
    const dot = (x, y, r) => { ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); };
    ctx.fillStyle = css(col.bg, col.strong, 0.07);
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) dot(cx(c), cy(r), P * 0.42);
    const band = css(col.bg, col.strong, 0.17), h = P * 0.42;
    for (const [r, a, b, old] of spans) {
      ctx.globalAlpha = lineA; ctx.fillStyle = old ? css(col.bg, col.strong, 0.1) : band;
      ctx.beginPath(); ctx.arc(cx(a), cy(r), h, Math.PI / 2, Math.PI * 1.5); ctx.arc(cx(b), cy(r), h, -Math.PI / 2, Math.PI / 2); ctx.fill();
      ctx.fillStyle = css(col.bg, col.strong, 0.4);
      for (let c = a; c <= b; c++) if (!log.has(id(r, c))) dot(cx(c), cy(r), Math.max(1, P / 36));
    }
    ctx.globalAlpha = 1;
    // the place a stopped email left
    ctx.lineWidth = Math.max(1.6, P / 24); ctx.strokeStyle = accent;
    if (rule && rule !== 3) for (const [e, v] of verdict) if (!v.ok) { ctx.beginPath(); ctx.arc(cx(e.c), cy(e.r), P * 0.28, 0, 7); ctx.stroke(); }
    for (const s of sprites.values()) {
      const h = s.cur.h; ctx.globalAlpha = s.cur.a;
      ctx.fillStyle = h === 0 ? strong : h === 1 ? accent : css(col.strong, col.accent, h); mark(s.e.k, s.cur);
    }
    ctx.globalAlpha = 1;
    if (rule === 3) {
      ctx.fillStyle = accent; ctx.fillRect(X + at * P - 1.5, Y, 3, R * P + 6);
      const l = X + (at - WINDOW + 1) * P; ctx.fillStyle = strong;
      const x0 = Math.max(X, l); ctx.fillRect(x0, Y + R * P + 3, X + at * P - x0, 3);
    }
  }

  /* ---- Words ---- */
  const many = (n) => `${n} ${n === 1 ? 'email' : 'emails'}`;
  const bad = () => [...verdict].filter(([e, v]) => !v.ok && (rule !== 3 || e.c >= at)).length;
  function describe({ r, c }) {
    const e = log.get(id(r, c)), who = NAMES[r], day = `Day ${c + 1}: `, out = rule === 3 ? 'reported' : 'stopped';
    if (e && e.k !== 'm') return `${day}${who} opts ${e.k === 'g' ? 'in' : 'out'}.`;
    if (!rule) return e ? `${day}an email goes to ${who}.` : `${day}nothing happens. Without a rule, every email to ${who} goes out.`;
    if (e) { const v = verdict.get(e); return `${day}the email to ${who} is ${v.ok ? (rule === 3 ? 'allowed' : 'sent') : out}. ${who} ${v.why}.`; }
    const v = state[r](c);
    return `${day}${who} ${v.why}, so emails to ${who} are ${v.ok ? (rule === 2 ? 'sent, at most one a week' : rule === 3 ? 'allowed' : 'sent') : out}.`;
  }
  function say(news) {
    const b = bad(), all = verdict.size;
    tally.textContent = rule === 0 ? `${all} marketing emails, none stopped` : rule === 3 ? `${fragment.length} of ${past} past events re-read, ${b} violations` : `${b} of ${all} marketing emails stopped`;
    if (!sel) return;
    const e = log.get(id(sel.r, sel.c)), who = NAMES[sel.r];
    readout.textContent = news || describe(sel);
    optButton.textContent = e ? 'Remove this' : state[sel.r](sel.c).ok ? `${who} opts out` : `${who} opts in`;
    optButton.dataset.k = e ? '' : state[sel.r](sel.c).ok ? 'w' : 'g';
    mailButton.textContent = `Send ${who} an email`; mailButton.hidden = !!e;
    optButton.dataset.mark = e ? 'x' : optButton.dataset.k;
    reset.hidden = log.size === original.size && [...log].every(([k, v]) => original.get(k) === v);
  }

  /* ---- Controls ---- */
  function setRule(n, sweep = true) {
    rule = n; poster.dataset.rule = n;
    $$('[name=rule]').forEach((i) => { i.checked = +i.value === n; });
    $$('[data-says]').forEach((d) => d.classList.toggle('on', +d.dataset.says === n));
    if (!picked) sel = firstPick();
    layout(sweep);
  }
  $$('[name=rule]').forEach((i) => i.addEventListener('change', () => { clearTimeout(intro); setRule(+i.value); }));
  $$('[data-rule].work-rule').forEach((a) => a.addEventListener('click', () => { clearTimeout(intro); setRule(+a.dataset.rule); }));
  when.addEventListener('input', () => { at = +when.value; layout(false); });

  // Change the picked cell, then say what that did to the emails.
  function change(k) {
    picked = true;
    const { r, c } = sel, old = log.get(id(r, c)), before = bad();
    if (k) put(r, c, k); else log.delete(id(r, c));
    layout(false);
    if (k === 'm') return;
    const d = bad() - before, n = many(Math.abs(d)), more = d > 0;
    if (!k && old.k === 'm') return say(`Day ${c + 1}: the email to ${NAMES[r]} is gone.`);
    const did = k ? `opts ${k === 'g' ? 'in' : 'out'}` : `no longer opts ${old.k === 'g' ? 'in' : 'out'}`;
    say(`Day ${c + 1}: ${NAMES[r]} ${did}. ${!d ? 'No email changes.' : rule === 3 ? `${Math.abs(d)} ${more ? 'more' : 'fewer'} ${Math.abs(d) === 1 ? 'email' : 'emails'} reported.` : `${n} ${Math.abs(d) === 1 ? 'is' : 'are'} now ${more ? 'stopped' : 'sent'}.`}`);
  }
  optButton.addEventListener('click', () => change(optButton.dataset.k));
  mailButton.addEventListener('click', () => change('m'));
  reset.addEventListener('click', () => { log.clear(); for (const [k, e] of original) log.set(k, e); layout(false); optButton.focus({ preventScroll: true }); });

  const cellAt = (ev) => {
    const o = poster.getBoundingClientRect(), c = Math.floor((ev.clientX - o.left - X) / P), r = Math.floor((ev.clientY - o.top - Y) / P);
    return r >= 0 && r < R && c >= 0 && c < C ? { r, c } : null;
  };
  const pick = (cell) => { sel = cell; picked = true; say(); kick(); };
  plot.addEventListener('click', (ev) => { const cell = cellAt(ev); if (cell) pick(cell); });
  plot.addEventListener('pointermove', (ev) => {
    if (ev.pointerType !== 'mouse') return;
    const cell = cellAt(ev);
    plot.style.cursor = cell ? 'pointer' : '';
    if (cell?.r !== hover?.r || cell?.c !== hover?.c) { hover = cell; kick(); }
  });
  plot.addEventListener('pointerleave', () => { if (hover) { hover = null; kick(); } });
  plot.addEventListener('keydown', (ev) => {
    const d = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[ev.key];
    if (d) { pick({ r: Math.min(R - 1, Math.max(0, sel.r + d[0])), c: Math.min(C - 1, Math.max(0, sel.c + d[1])) }); ev.preventDefault(); }
  });

  // Until the visitor picks a spot: someone who never opts in, just before their
  // first email (or before the rule changes), so the first button has an effect.
  function firstPick() {
    const never = rows.filter((row) => row.length && row.every((e) => e.k === 'm')).sort((a, b) => b.length - a.length)[0] || rows[0];
    const { r, c } = never[0] || { r: 0, c: 0 };
    if (rule === 3) for (let d = at - 1; d > at - WINDOW; d--) if (!log.has(id(r, d))) return { r, c: d };
    return { r, c: Math.max(0, c - 1) };
  }

  /* ---- Size and theme ---- */
  function size() {
    const o = poster.getBoundingClientRect(), b = plot.getBoundingClientRect();
    if (o.width === W && o.height === H && b.height === plot.h) return;
    W = o.width; H = o.height; plot.h = b.height;
    const d = Math.min(2, devicePixelRatio || 1); cv.width = Math.round(W * d); cv.height = Math.round(H * d); resting = false;
    const oldC = C;
    const wide = matchMedia('(min-width: 40rem)').matches;
    names = parseFloat(getComputedStyle(plot).paddingLeft); R = NAMES.length; C = wide ? MAXC : 10;
    P = Math.min((b.width - names) / C, b.height / R);
    X = b.left - o.left + names; Y = b.top - o.top;
    $('.last').textContent = `Day ${C}`; when.max = C - 1; if (C !== oldC) at = Math.round(C * 0.6);
    when.value = at; hover = null;
    const under = $('.under');
    for (const [k, v] of [['--p', P + 'px'], ['--n', C - 3], ['--w', C * P + 'px'], ['--x', X + o.left - under.getBoundingClientRect().left + 'px']]) under.style.setProperty(k, v);
    if (sel && sel.c >= C) picked = false;
    sprites.clear(); judge(); setRule(rule, false);
    for (const s of sprites.values()) s.cur = { ...s.to }, s.from = { ...s.to }, s.done = true;
    draw(true);
  }
  const recolour = () => { colours(); resting = false; draw(raf !== 0); };
  const first = +($('[name=rule]:checked')?.value ?? 1);
  colours(); size();
  new ResizeObserver(size).observe(poster);
  document.fonts?.ready.then(draw);
  new MutationObserver(recolour).observe(document.documentElement, { attributeFilter: ['data-theme'] });
  matchMedia('(prefers-color-scheme: light)').addEventListener('change', recolour);
  // Start with every email in place, then let the first rule run over the days once.
  if (calm.matches) setRule(first); else { $$('[data-says]').forEach((d) => d.classList.toggle('on', +d.dataset.says === first)); $$('[name=rule]').forEach((i) => { i.checked = +i.value === first; }); intro = setTimeout(() => setRule(first), 650); }
})();
