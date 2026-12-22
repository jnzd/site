// The poster on the landing page. Every cell holds at most one event: a marketing email
// (m), another email (t), an opt-in (g) or opt-out (w). Rows are people,
// columns are days. The rule chosen on the page judges each email from the
// events in its row; nothing about the verdicts is drawn by hand.
(() => {
  const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
  const poster = $('.poster'), cv = poster.querySelector('canvas'), ctx = cv.getContext('2d');
  const plot = $('.plot'), bar = $('.bar'), readout = $('.readout'), tally = $('.tally'), when = $('.when'), reset = $('.reset');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const WINDOW = 10, WEEK = 7, MAXR = 60, MAXC = 72;

  /* ---- The log ---- */
  let seed = 11;
  const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const log = new Map(), added = new Set();
  const id = (r, c) => r * MAXC + c;
  const put = (r, c, k) => { const e = { r, c, k }; log.set(id(r, c), e); return e; };
  {
    // The shop mails many people on the same few days, hence the vertical bands.
    const campaign = Array.from({ length: MAXC }, () => (rnd() < 0.36 ? 0.55 + rnd() * 0.35 : 0.08));
    for (let r = 0; r < MAXR; r++) {
      const habit = rnd();
      let on = false, next = habit < 0.24 ? Infinity : Math.floor(rnd() * 12);
      for (let c = 0; c < MAXC; c++) {
        if (c >= next) {
          if (!on) { put(r, c, 'g'); on = true; next = habit < 0.5 ? Infinity : c + 4 + Math.floor(rnd() * 12); }
          else if (habit < 0.68) { put(r, c, 'g'); next = c + 5 + Math.floor(rnd() * 7); } // renews
          else { put(r, c, 'w'); on = false; next = c + 5 + Math.floor(rnd() * 14); }
        } else if (rnd() < campaign[c]) put(r, c, 'm');
        else if (rnd() < 0.2) put(r, c, 't');
      }
    }
  }

  /* ---- The rules ---- */
  // (NOT opts_out) SINCE[0,w) opts_in, for one person at one day: the latest of
  // the two events decides, and it has to be recent enough.
  function optedIn(row, day, w) {
    let last = null;
    for (const e of row) if (e.c <= day && (e.k === 'g' || e.k === 'w')) last = e;
    if (!last) return { ok: false, why: 'no opt-in yet' };
    if (last.k === 'w') return { ok: false, why: `opted out on day ${last.c + 1}` };
    if (day - last.c >= w) return { ok: false, why: `the opt-in from day ${last.c + 1} is too old` };
    return { ok: true, why: `opted in on day ${last.c + 1}` };
  }
  // The part of the past the new policy can still depend on: opt-ins and opt-outs
  // whose age on the first new day is within the window.
  const needed = (e, at) => e.c < at && e.c > at - WINDOW && (e.k === 'g' || e.k === 'w');

  let R = 0, C = 0, P = 0, X = 0, Y = 0, W = 0, H = 0, rule = 0, at = 18;
  let rows = [], verdict = new Map(), spans = [], fragment = [], past = 0;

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
      if (rule) for (let c = 0, s = -1; c <= C; c++) {
        const ok = c < C && holds(c).ok, cut = rule === 3 && c === at;
        if (s >= 0 && (!ok || cut)) { spans.push([r, s, c - 1, rule === 3 && s < at]); s = -1; }
        if (ok && s < 0) s = c;
      }
      let sent = -Infinity; // the last marketing email this person received
      for (const e of row) if (e.k === 'm') {
        let v = rule ? holds(e.c) : { ok: true, why: 'there is no rule' };
        if (rule === 2 && v.ok) { if (e.c - sent < WEEK) v = { ok: false, why: `the last one went out on day ${sent + 1}` }; else sent = e.c; }
        verdict.set(e, v);
      }
    });
    fragment.sort((a, b) => a.c - b.c || a.r - b.r);
  }

  /* ---- Drawing: each event is a sprite that eases to where its verdict puts it ---- */
  const col = {};
  const sprites = new Map(); // event -> sprite; copies of re-read events use the key 'copy:id'
  let intro = 0, raf = 0, lineA = 0, hover = null, keyCursor = false;
  // A copy of the field at rest, made when something is first pointed at, so
  // that moving the outline redraws one image, not every mark.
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

  // x,y position; s half size; q squareness 0..1; h how vermilion; a opacity.
  function layout(sweep) {
    judge();
    const pile = rule === 3 ? fragment : rule ? [...verdict].filter(([, v]) => !v.ok).map(([e]) => e).sort((a, b) => a.c - b.c || a.r - b.r) : [];
    const box = bar.getBoundingClientRect(), top = box.top - poster.getBoundingClientRect().top, bh = box.height;
    let n = Math.max(2, Math.round(bh / P)); while (Math.floor(W / (bh / n)) * n < pile.length) n++;
    const q = bh / n, spot = new Map(pile.map((e, i) => [e, { x: (Math.floor(i / n) + 0.5) * q, y: top + (i % n + 0.5) * q, s: rule === 3 ? q * 0.33 : q / 2 - 0.5, q: 1, a: 1 }]));
    for (const s of sprites.values()) s.alive = false;
    const wait = (c) => (sweep ? (rule === 3 ? 0 : (c / C) * 750) : 0);
    for (const row of rows) for (const e of row) {
      const home = { x: cx(e.c), y: cy(e.r), s: e.k === 'm' ? P * 0.37 : e.k === 't' ? P * 0.12 : P * 0.33, q: 0, h: 0, a: 1 };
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
      if (typeof k === 'string') { aim(k, s.e, { x: cx(s.e.c), y: cy(s.e.r), s: P * 0.33, q: 0, h: 0, a: 0 }, 0); s.dead = true; } else sprites.delete(k);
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
    const { x, y, s, q } = p; if (s <= 0) return;
    if (k === 'g' || k === 'w') {
      const w = Math.max(1.6, s * 0.36);
      ctx.fillRect(x - s, y - w / 2, 2 * s, w); if (k === 'g') ctx.fillRect(x - w / 2, y - s, w, 2 * s);
    } else if (q > 0.98) ctx.fillRect(x - s, y - s, 2 * s, 2 * s);
    else { ctx.beginPath(); if (q > 0.02 && ctx.roundRect) ctx.roundRect(x - s, y - s, 2 * s, 2 * s, s * (1 - q)); else ctx.arc(x, y, s, 0, 7); ctx.fill(); }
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
    if (hover) { ctx.strokeStyle = css(col.accent); ctx.lineWidth = keyCursor ? 2.5 : 1.5; ctx.strokeRect(X + hover.c * P, Y + hover.r * P, P, P); }
  }

  function drawField() {
    const strong = css(col.strong), muted = css(col.muted), accent = css(col.accent);
    // the empty grid
    ctx.fillStyle = css(col.faint);
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) if (!log.has(id(r, c))) ctx.fillRect(cx(c) - 0.75, cy(r) - 0.75, 1.5, 1.5);
    // where the opt-in holds, a line runs along the row
    ctx.fillStyle = css(col.strong, col.bg, 0.35);
    for (const [r, a, b, old] of spans) { ctx.globalAlpha = lineA * (old ? 0.25 : 1); ctx.fillRect(cx(a), cy(r) - 0.5, cx(b) - cx(a) + P / 2, 1); }
    ctx.globalAlpha = 1;
    // the place a stopped email left
    ctx.lineWidth = 1; ctx.strokeStyle = css(col.accent, col.bg, 0.3);
    if (rule && rule !== 3) for (const [e, v] of verdict) if (!v.ok) { ctx.beginPath(); ctx.arc(cx(e.c), cy(e.r), P * 0.17, 0, 7); ctx.stroke(); }
    for (const s of sprites.values()) {
      ctx.globalAlpha = s.cur.a; const t = s.e.k === 't', h = s.cur.h;
      ctx.fillStyle = h === 0 ? (t ? muted : strong) : h === 1 ? accent : css(t ? col.muted : col.strong, col.accent, h); mark(s.e.k, s.cur);
    }
    ctx.globalAlpha = 1;
    if (rule === 3) {
      ctx.fillStyle = accent; ctx.fillRect(X + at * P - 1.5, Y, 3, R * P + 6);
      const l = X + (at - WINDOW + 1) * P; ctx.fillStyle = strong;
      const x0 = Math.max(X, l); ctx.fillRect(x0, Y + R * P + 3, X + at * P - x0, 3);
    }
  }

  /* ---- Words ---- */
  const names = { m: 'marketing email', t: 'ticket email', g: 'opts in', w: 'opts out' };
  function describe({ r, c }) {
    const e = log.get(id(r, c)), who = `Day ${c + 1}, person ${r + 1}: `;
    if (!e) return who + 'nothing yet.';
    if (e.k === 't') return who + 'ticket email, the rule does not concern it.';
    if (e.k !== 'm') return who + names[e.k] + (rule === 3 && c < at ? (needed(e, at) ? ', read again.' : ', too old to matter.') : '.');
    const v = verdict.get(e);
    return `${who}marketing email ${v.ok ? (rule === 3 ? 'is fine' : 'goes out') : rule === 3 ? 'is reported' : 'is stopped'}, ${v.why}.`;
  }
  function point() { // the words under the field, for the cell being pointed at
    const t = hover ? describe(hover) : 'The data is made up. Pick an email to see why it was stopped, or an empty spot to add one.';
    if (readout.textContent !== t) readout.textContent = t;
  }
  function say() {
    const bad = [...verdict].filter(([e, v]) => !v.ok && (rule !== 3 || e.c >= at)).length, all = verdict.size;
    tally.textContent = rule === 0 ? `${all} marketing emails, none stopped` : rule === 3 ? `${fragment.length} of ${past} past events re-read, ${bad} violations` : `${bad} of ${all} marketing emails stopped`;
    point();
  }

  /* ---- Controls ---- */
  function setRule(n, sweep = true) {
    rule = n; poster.dataset.rule = n;
    $$('[name=rule]').forEach((i) => { i.checked = +i.value === n; });
    $$('[data-says]').forEach((d) => d.classList.toggle('on', +d.dataset.says === n));
    layout(sweep);
  }
  $$('[name=rule]').forEach((i) => i.addEventListener('change', () => { clearTimeout(intro); setRule(+i.value); }));
  $$('[data-rule].work-rule').forEach((a) => a.addEventListener('click', () => { clearTimeout(intro); setRule(+a.dataset.rule); }));
  when.addEventListener('input', () => { at = +when.value; layout(false); });

  const brush = () => $('[name=brush]:checked').value;
  function add(cell, inspect) {
    hover = cell;
    if (!log.has(id(cell.r, cell.c))) { put(cell.r, cell.c, brush()); added.add(id(cell.r, cell.c)); reset.disabled = false; layout(false); } else if (inspect) { point(); kick(); }
  }
  reset.addEventListener('click', () => { for (const k of added) log.delete(k); added.clear(); reset.disabled = true; hover = null; layout(false); plot.focus({ preventScroll: true }); });

  const cellAt = (ev) => {
    const b = plot.getBoundingClientRect(), o = poster.getBoundingClientRect();
    const c = Math.floor((ev.clientX - o.left - X) / P), r = Math.floor((ev.clientY - o.top - Y) / P);
    return b.width && r >= 0 && c >= 0 && r < R && c < C ? { r, c } : null;
  };
  // touch-action is pan-y: a vertical swipe scrolls the page (and cancels the
  // pointer), a sideways drag draws along the days, a tap adds on release.
  let down = null;
  plot.addEventListener('pointerdown', (ev) => { if (ev.button) return; keyCursor = false; down = { x: ev.clientX, y: ev.clientY, cell: cellAt(ev), drew: false }; });
  plot.addEventListener('pointermove', (ev) => {
    const cell = cellAt(ev);
    if (!down) { if (ev.pointerType === 'mouse' && (cell?.r !== hover?.r || cell?.c !== hover?.c)) { hover = cell; keyCursor = false; point(); kick(); } return; }
    const dx = Math.abs(ev.clientX - down.x), dy = Math.abs(ev.clientY - down.y);
    if (!down.drew && (Math.hypot(dx, dy) < 7 || (ev.pointerType === 'touch' && dx < 2 * dy))) return;
    if (!down.drew) { down.drew = true; plot.setPointerCapture(ev.pointerId); if (down.cell) add(down.cell); }
    const p = hover || cell; if (!cell || !p) return;
    const n = Math.max(Math.abs(cell.c - p.c), Math.abs(cell.r - p.r), 1);
    for (let i = 1; i <= n; i++) add({ r: Math.round(p.r + ((cell.r - p.r) * i) / n), c: Math.round(p.c + ((cell.c - p.c) * i) / n) });
    point();
  });
  plot.addEventListener('pointerup', (ev) => { const cell = cellAt(ev); if (down && !down.drew && cell) add(cell, true); down = null; });
  plot.addEventListener('pointercancel', () => { down = null; });
  plot.addEventListener('pointerleave', (ev) => { if (ev.pointerType === 'mouse' && !down) { hover = null; point(); kick(); } });
  plot.addEventListener('keydown', (ev) => {
    const d = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[ev.key];
    if (d) { keyCursor = true; hover = hover ? { r: Math.min(R - 1, Math.max(0, hover.r + d[0])), c: Math.min(C - 1, Math.max(0, hover.c + d[1])) } : { r: 0, c: 0 }; point(); kick(); ev.preventDefault(); }
    else if ((ev.key === 'Enter' || ev.key === ' ') && hover) { add(hover, true); ev.preventDefault(); }
  });
  plot.addEventListener('blur', () => { if (keyCursor) { hover = null; keyCursor = false; point(); kick(); } });

  /* ---- Size and theme ---- */
  function size() {
    const o = poster.getBoundingClientRect(), b = plot.getBoundingClientRect();
    if (o.width === W && o.height === H && b.height === plot.h) return;
    W = o.width; H = o.height; plot.h = b.height;
    const d = Math.min(2, devicePixelRatio || 1); cv.width = Math.round(W * d); cv.height = Math.round(H * d); resting = false;
    const oldC = C;
    C = Math.min(MAXC, Math.round(b.width / (W < 700 ? 19.5 : 23))); P = b.width / C; R = Math.min(MAXR, Math.floor(b.height / P));
    X = b.left - o.left; Y = b.top - o.top;
    $('.last').textContent = `Day ${C}`; when.max = C - 1; if (C !== oldC) at = Math.round(C * 0.6);
    when.value = at; when.style.setProperty('--p', P + 'px'); hover = null;
    sprites.clear(); setRule(rule, false);
    for (const s of sprites.values()) s.cur = { ...s.to }, s.from = { ...s.to }, s.done = true;
    draw(true);
  }
  const recolour = () => { colours(); resting = false; draw(raf !== 0); };
  const first = +($('[name=rule]:checked')?.value ?? 1);
  colours(); size();
  new ResizeObserver(size).observe(poster);
  new MutationObserver(recolour).observe(document.documentElement, { attributeFilter: ['data-theme'] });
  matchMedia('(prefers-color-scheme: light)').addEventListener('change', recolour);
  // Start with every email in place, then let the first rule run over the days once.
  if (calm.matches) setRule(first); else { $$('[data-says]').forEach((d) => d.classList.toggle('on', +d.dataset.says === first)); $$('[name=rule]').forEach((i) => { i.checked = +i.value === first; }); intro = setTimeout(() => setRule(first), 650); }
})();
