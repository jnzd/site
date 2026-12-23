// Section rail and reading progress.
// Scrolling only reads window.scrollY: heading positions are measured once
// (and again on resize or when fonts load), and only what changed is written.
(() => {
  const rail = document.querySelector('.rail');
  const bar = document.querySelector('.progress');
  const post = document.querySelector('.post');
  const links = rail ? [...rail.querySelectorAll('a')] : [];
  const sections = links.map((a) => document.getElementById(a.dataset.target));
  const levels = links.map((a) => Number(a.className.match(/l(\d)/)?.[1] || 1));
  const names = links.map((a) => a.querySelector('.name').textContent);
  const nums = links.map((a) => a.dataset.num || '');
  const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const trail = rail && rail.querySelector('.rail-trail');
  const trailC = trail && trail.querySelector('.c');
  const trailS = trail && trail.querySelector('.s');
  // The contents menu lists the same sections in the same order.
  const menu = document.getElementById('contents');
  const entries = menu ? [...menu.querySelectorAll('a')] : [];
  let start = 0, span = 1, railH = 0;
  let tops = [];  // each heading's position in the document, px
  let pos = [];   // each tick's position on the rail, 0..1
  let shownCurrent = -2, passedUpTo = -1, visible = null;

  // Measures everything first and writes afterwards, so the browser lays the
  // page out at most once per call.
  function layout() {
    const box = post.getBoundingClientRect(), sy = window.scrollY;
    start = box.top + sy;
    // (Not offsetHeight: it leaves out the zoom that wide screens put on <main>.)
    span = Math.max(1, box.height - window.innerHeight * 0.5);
    tops = sections.map((s) => s.getBoundingClientRect().top + sy);
    pos = tops.map((t) => Math.min(1, Math.max(0, (t - start) / span)));
    const railBox = rail && rail.getBoundingClientRect();
    railH = rail ? railBox.height : 0;
    // Free margin between the text column and the labels, for the trail.
    if (rail) {
      const textRight = box.right - parseFloat(getComputedStyle(post).paddingRight);
      const labelRight = railBox.left - 14 - 9;
      rail.style.setProperty('--room', Math.max(56, labelRight - textRight - 24) + 'px');
    }
    links.forEach((a, i) => { a.style.top = (pos[i] * 100) + '%'; });
    passedUpTo = -1;
    links.forEach((a) => a.classList.remove('passed'));
    shownCurrent = -2;
    update();
  }

  function update() {
    const sy = window.scrollY;
    const progress = Math.min(1, Math.max(0, (sy + window.innerHeight * 0.25 - start) / span));
    if (bar) bar.style.setProperty('--p', progress.toFixed(4));
    if (!rail) return;
    rail.style.setProperty('--p', progress.toFixed(4));
    rail.style.setProperty('--py', (progress * railH).toFixed(1) + 'px');
    const show = sy > window.innerHeight * 0.5;
    if (show !== visible) { rail.classList.toggle('visible', show); visible = show; }
    // Ticks before the progress point are "passed" (positions are sorted).
    let upTo = -1;
    while (upTo + 1 < pos.length && pos[upTo + 1] <= progress) upTo++;
    for (let i = Math.min(upTo, passedUpTo) + 1; i <= Math.max(upTo, passedUpTo); i++) links[i].classList.toggle('passed', i <= upTo);
    passedUpTo = upTo;
    // The current heading is the last one above 30% of the window.
    const line = sy + window.innerHeight * 0.3;
    let current = -1;
    while (current + 1 < tops.length && tops[current + 1] <= line) current++;
    if (current === shownCurrent) return;
    for (const list of [links, entries]) {
      list[shownCurrent]?.removeAttribute('aria-current');
      list[current]?.setAttribute('aria-current', 'location');
    }
    shownCurrent = current;
    if (trail) {
      let chapter = current;
      while (chapter > 0 && levels[chapter] !== 1) chapter--;
      trailC.textContent = chapter >= 0 ? names[chapter] : '';
      if (current > chapter) {
        const n = nums[current], title = n ? names[current].slice(n.length).trim() : names[current];
        trailS.innerHTML = n ? `<span class="num">${esc(n)}</span> ${esc(title)}` : esc(title);
      } else trailS.textContent = '';
    }
  }

  // Hovering in the band left of the line: the nearest tick (within 14px) is
  // highlighted with its name (cut to the free margin); other ticks within
  // 70px show their numbers in grey, fading with distance. In a long stretch with no ticks nearby, the closest tick above
  // and below are shown instead. Labels never overlap: closer ones win.
  // Work is done at most once per frame, with the rail measured on entry.
  const zone = rail && rail.querySelector('.rail-zone');
  if (zone) {
    const RANGE = 70, HIT = 14, GAP = 15;
    let lit = [], hot = -1, railTop = 0, lastY = null, pending = false;
    const clear = () => {
      lit.forEach((i) => {
        links[i].classList.remove('hot', 'near');
        const nm = links[i].querySelector('.name');
        nm.style.opacity = '';
        nm.textContent = names[i];
      });
      lit = [];
      hot = -1;
    };
    const render = () => {
      pending = false;
      if (lastY === null) return;
      clear();
      const y = lastY - railTop;
      const dist = pos.map((p, i) => ({ i, ty: p * railH, d: Math.abs(p * railH - y) })).sort((p, q) => p.d - q.d);
      let pick = dist.filter((x) => x.d <= RANGE);
      if (!pick.length) {
        const above = dist.find((x) => x.ty < y), below = dist.find((x) => x.ty >= y);
        pick = [above, below].filter(Boolean).map((x) => ({ ...x, far: true }));
      }
      const taken = [];
      for (const x of pick) {
        if (taken.some((t) => Math.abs(t - x.ty) < GAP)) continue;
        taken.push(x.ty);
        lit.push(x.i);
        if (x === pick[0] && x.d <= HIT && !x.far) {
          links[x.i].classList.add('hot');
          hot = x.i;
          const n = nums[x.i];
          if (n) links[x.i].querySelector('.name').innerHTML = `<span class="num">${esc(n)}</span> ${esc(names[x.i].slice(n.length).trim())}`;
          continue;
        }
        links[x.i].classList.add('near');
        // Neighbours show only their number; only the nearest is named in full.
        if (nums[x.i]) links[x.i].querySelector('.name').textContent = nums[x.i];
        links[x.i].querySelector('.name').style.opacity = x.far ? 0.55 : Math.max(0.2, 1 - x.d / RANGE).toFixed(2);
      }
    };
    zone.addEventListener('mouseenter', () => {
      const r = rail.getBoundingClientRect();
      railTop = r.top;
      railH = r.height;
      rail.classList.add('hovering');
    });
    zone.addEventListener('mousemove', (e) => {
      lastY = e.clientY;
      if (!pending) { pending = true; requestAnimationFrame(render); }
    });
    zone.addEventListener('mouseleave', () => { lastY = null; clear(); rail.classList.remove('hovering'); });
    zone.addEventListener('click', () => { if (hot >= 0) links[hot].click(); });
  }

  // The menu opens at the current section. Following a link closes it and puts
  // the keyboard (and a screen reader) at the heading, not back at the button.
  if (menu?.hidePopover) {
    menu.addEventListener('toggle', (e) => {
      const a = e.newState === 'open' && entries[shownCurrent];
      if (a) menu.scrollTop = a.offsetTop - menu.clientHeight / 2;
    });
    menu.addEventListener('click', (e) => {
      const a = e.target.closest('a');
      if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      menu.hidePopover();
      // (In a talk, the id is on the slide around the heading.)
      const target = sections[entries.indexOf(a)];
      const heading = target.matches('section') ? target.querySelector('h2, h3') || target : target;
      heading.tabIndex = -1;
      // Once the link was followed: jumping to a slide takes the focus away.
      setTimeout(() => heading.focus({ preventScroll: true }));
    });
  }

  let queued = false;
  window.addEventListener('scroll', () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; update(); });
  }, { passive: true });
  window.addEventListener('resize', layout);
  // Fonts and images that load late and slides that change size move the
  // headings. The observer also reports once at the start, right after the
  // browser's own layout, when measuring costs nothing extra.
  if ('ResizeObserver' in window) {
    const ro = new ResizeObserver(layout);
    for (const el of [post, document.querySelector('.hero')]) if (el) ro.observe(el);
  } else {
    window.addEventListener('load', layout);
    layout();
  }
})();

// Sideways-scrolling boxes (wide formulas, code, tables) fade out on each edge
// that has more content beyond it, so it is clear they continue.
(() => {
  const boxes = [...document.querySelectorAll('.table-scroll, .katex-display, pre, ol.algorithm-lines, .talk .figure-body:has(> svg)')];
  function moreOf(el) {
    const max = el.scrollWidth - el.clientWidth;
    const left = el.scrollLeft > 1;
    const right = max > 1 && el.scrollLeft < max - 1;
    return left && right ? 'both' : left ? 'left' : right ? 'right' : '';
  }
  function set(el, more) {
    if ((el.dataset.more || '') === more) return;
    // Without a mouse, a box has to take the focus to be scrolled.
    if (!more) {
      delete el.dataset.more;
      for (const a of ['tabindex', 'role', 'aria-label']) el.removeAttribute(a);
      return;
    }
    el.dataset.more = more;
    if (el.hasAttribute('tabindex')) return;
    el.tabIndex = 0;
    if (el.tagName !== 'OL') el.setAttribute('role', 'group');
    el.setAttribute('aria-label', `${el.matches('.katex-display') ? 'Formula' : el.matches('.table-scroll') ? 'Table' : el.matches('ol') ? 'Algorithm' : el.matches('.figure-body') ? 'Diagram' : 'Code'}, scrolls sideways`);
  }
  const mark = (el) => set(el, moreOf(el));
  // All boxes are measured before any is changed.
  const markAll = () => boxes.map(moreOf).forEach((more, i) => set(boxes[i], more));
  boxes.forEach((el) => el.addEventListener('scroll', () => mark(el), { passive: true }));
  window.addEventListener('resize', markAll);
  window.addEventListener('load', markAll);
  if (document.fonts) document.fonts.ready.then(markAll);
  markAll();
})();

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

// Runs a title drawing's animation while it is on screen, with a button to
// pause it. The choice holds for every page and visit. (Also used by art.js.)
function animateWhileVisible(svg, start, stop) {
  let visible = false, paused = false;
  try { paused = localStorage.getItem('motion') === 'off'; } catch {}
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'motion-toggle';
  const render = () => {
    b.innerHTML = `<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="${paused ? 'M5 3l8 5-8 5z' : 'M4 3h3v10H4zM9 3h3v10H9z'}"/></svg>`;
    b.title = paused ? 'Play the animation' : 'Pause the animation';
    b.setAttribute('aria-label', b.title);
  };
  const apply = () => (visible && !paused ? start() : stop());
  b.addEventListener('click', () => {
    paused = !paused;
    try { paused ? localStorage.setItem('motion', 'off') : localStorage.removeItem('motion'); } catch {}
    render();
    apply();
  });
  render();
  svg.after(b);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; apply(); }).observe(svg);
}

// Title page visual: four layers from the law down to a running system. Many
// events at the top thin out layer by layer; now and then one falls through,
// and about half stop at the refinement layer. Seeded, so it looks the same
// on every visit.
(() => {
  const svg = document.getElementById('hero-layers');
  if (!svg) return;
  const NS = 'http://www.w3.org/2000/svg';
  const el = (tag, attrs, parent = svg) => {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    parent.appendChild(e);
    return e;
  };
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const CX = 220, HW = 185, HH = 34, GAP = 78, TOP = 52;
  const accentLine = 'color-mix(in srgb, var(--accent) 55%, var(--line))';
  const layers = [
    { name: 'Law', sub: 'Directive 2002/58/EC', dots: 34, color: 'var(--faint)', r: 1.6 },
    { name: 'Lex specification', sub: 'abstract events', dots: 20, color: 'var(--tok-fn)', r: 2 },
    { name: 'Refinement', sub: 'assume · strengthen', dots: 0, accent: true },
    { name: 'Running system', sub: 'enforced at runtime', dots: 8, color: 'var(--accent)', r: 2.6 },
  ];
  const yOf = (i) => TOP + i * GAP;
  const diamond = (y, dy = 0) => `${CX - HW},${y + dy} ${CX},${y - HH + dy} ${CX + HW},${y + dy} ${CX},${y + HH + dy}`;
  const inside = () => {
    for (;;) {
      const u = rnd() * 2 - 1, v = rnd() * 2 - 1;
      if (Math.abs(u) + Math.abs(v) < 0.78) return [CX + u * HW, v * HH];
    }
  };

  const defs = el('defs', {});
  const gradient = (id, from, to) => {
    const g = el('linearGradient', { id, x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
    el('stop', { offset: 0, 'stop-color': from }, g);
    el('stop', { offset: 1, 'stop-color': to }, g);
  };
  gradient('hl-plane', 'var(--panel)', 'var(--bg)');
  gradient('hl-accent', 'color-mix(in srgb, var(--accent) 16%, var(--bg))', 'color-mix(in srgb, var(--accent) 6%, var(--bg))');

  // Bottom layer first, so the upper layers sit in front.
  for (let i = layers.length - 1; i >= 0; i--) {
    const L = layers[i], y = yOf(i);
    el('polygon', { points: diamond(y, 5), fill: 'color-mix(in srgb, var(--strong) 7%, var(--bg))' });
    el('polygon', { points: diamond(y), fill: L.accent ? 'url(#hl-accent)' : 'url(#hl-plane)', stroke: L.accent ? accentLine : 'var(--line)' });
    for (let k = 0; k < L.dots; k++) {
      const [x, dy] = inside();
      el('circle', { cx: x, cy: y + dy, r: L.r, fill: L.color, opacity: i === 0 ? 0.7 : 0.85 });
    }
    el('line', { x1: CX + HW, y1: y, x2: CX + HW + 16, y2: y, stroke: L.accent ? accentLine : 'var(--line)' });
    el('text', { x: CX + HW + 22, y: y - 2, class: 'mono name ' + (L.accent ? 'acc' : 'txt'), 'font-size': 11.5 }).textContent = L.name;
    el('text', { x: CX + HW + 22, y: y + 12, class: 'mono mut sub', 'font-size': 9 }).textContent = L.sub;
  }
  if (reduceMotion) return;

  const fx = el('g', {});
  const live = [];
  function spawn() {
    if (live.length >= 4) return;
    const [x, dy] = inside();
    const stops = rnd() < 0.5;
    live.push({ c: el('circle', { cx: x, r: 2.2, fill: 'var(--tok-fn)' }, fx), x, dy, t: 0, end: stops ? 2 : 3, stops });
  }
  let last = 0, lastSpawn = -2000;
  function tick(now) {
    const dt = Math.min(50, now - (last || now));
    last = now;
    if (!running) return;
    if (document.hidden) { requestAnimationFrame(tick); return; }
    if (now - lastSpawn > 1500) { spawn(); lastSpawn = now; }
    for (let i = live.length - 1; i >= 0; i--) {
      const p = live[i];
      p.t += dt / 2600; // one layer per 2.6 s
      const pos = Math.min(p.t, p.end);
      const y = yOf(0) + pos * GAP + p.dy;
      p.c.setAttribute('cy', y);
      p.c.setAttribute('fill', pos > 2 ? 'var(--accent)' : 'var(--tok-fn)');
      p.c.setAttribute('opacity', Math.min(1, p.t * 3));
      if (p.t >= p.end) {
        const mark = el('circle', { cx: p.x, cy: y, r: 3, class: p.stops ? 'ring' : 'ripple', 'stroke-width': 1.2 }, fx);
        mark.animate([{ r: 3, opacity: 0.9 }, { r: 12, opacity: 0 }], { duration: 1400, easing: 'ease-out' }).onfinish = () => mark.remove();
        p.c.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 900, fill: 'forwards' }).onfinish = () => p.c.remove();
        live.splice(i, 1);
      }
    }
    requestAnimationFrame(tick);
  }
  // Only animate while the drawing is on screen.
  let running = false;
  animateWhileVisible(svg, () => {
    if (!running) { running = true; last = 0; requestAnimationFrame(tick); }
  }, () => { running = false; });
})();

// Web-only figures draw their branches once they scroll into view.
(() => {
  if (reduceMotion || !('IntersectionObserver' in window)) return;
  const figs = document.querySelectorAll('.refinement-tree');
  const io = new IntersectionObserver((entries) => entries.forEach((e) => {
    if (e.isIntersecting) { e.target.classList.add('in-view'); io.unobserve(e.target); }
  }), { threshold: 0.4 });
  figs.forEach((f) => { f.classList.add('animate'); io.observe(f); });
})();

// Practical-work talk title visual: a sentence of the GDPR next to the Lex rule
// that formalizes it. One phrase after the other lights up and is linked to
// the part of the rule it became.
(() => {
  const svg = document.getElementById('hero-lex');
  if (!svg) return;
  const NS = 'http://www.w3.org/2000/svg';
  const el = (tag, attrs, parent = svg) => {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    parent.appendChild(e);
    return e;
  };
  const back = el('g', {}), links = el('g', {}), front = el('g', {});
  // Law text, with the phrases that map to the rule marked by their pair number.
  const law = [
    [['Personal data shall be']],
    [['processed', 0], [' '], ['lawfully', 1], [',']],
    [['fairly', 2], [' and in a']],
    [['transparent', 3], [' manner in']],
    [['relation to the data subject.']],
  ];
  const lex = [
    [['rule', 'kw']],
    [['  whenever', 'kw']],
    [['    '], ['PersonalDataProcessing', 'fn', 0], ['(ep, x, z)']],
    [['  oblige', 'kw']],
    [['    '], ['lawfulness', 'fn', 1], ['(ep)']],
    [['    '], ['fairness', 'fn', 2], ['(ep)']],
    [['    '], ['transparency', 'fn', 3], ['(ep)']],
  ];
  el('rect', { x: 0.5, y: 18.5, width: 214, height: 196, rx: 8, class: 'lex-box' }, back);
  el('rect', { x: 268.5, y: 18.5, width: 311, height: 196, rx: 8, class: 'lex-box' }, back);
  el('text', { x: 14, y: 40, class: 'mono sub' }, front).textContent = 'GDPR · Art. 5(1)(a)';
  el('text', { x: 282, y: 40, class: 'mono sub' }, front).textContent = 'Lex';
  const marks = [[], [], [], []];
  law.forEach((line, i) => {
    const t = el('text', { x: 14, y: 72 + i * 26, class: 'law' }, front);
    for (const [s, k] of line) {
      const sp = el('tspan', {}, t);
      sp.textContent = s.replace(/^ /, ' ');
      if (k !== undefined) { sp.classList.add('phrase'); marks[k].push(sp); }
    }
  });
  lex.forEach((line, i) => {
    const t = el('text', { x: 282, y: 66 + i * 21, class: 'mono code' }, front);
    t.setAttribute('xml:space', 'preserve');
    for (const [s, c, k] of line) {
      const sp = el('tspan', { class: c || 'plain' }, t);
      sp.textContent = s.replace(/ /g, ' ');
      if (k !== undefined) marks[k].push(sp);
    }
  });
  // Highlights and links, laid out once the text can be measured.
  const pairs = [];
  function layout() {
    back.querySelectorAll('.hl').forEach((e) => e.remove());
    links.replaceChildren();
    pairs.length = 0;
    marks.forEach(([a, b], k) => {
      const A = a.getBBox(), B = b.getBBox();
      const ha = el('rect', { x: A.x - 3, y: A.y - 1, width: A.width + 6, height: A.height + 2, rx: 3, class: 'hl' }, back);
      const hb = el('rect', { x: B.x - 3, y: B.y - 1, width: B.width + 6, height: B.height + 2, rx: 3, class: 'hl' }, back);
      // From the end of the line of text, not of the phrase: a link through the
      // words after it would look like they are struck out.
      const T = a.parentNode.getBBox();
      const x1 = T.x + T.width + 5, y1 = A.y + A.height / 2, x2 = B.x - 4, y2 = B.y + B.height / 2;
      const m = (x1 + x2) / 2;
      const p = el('path', { d: `M${x1} ${y1}C${m} ${y1} ${m} ${y2} ${x2} ${y2}`, class: 'link' }, links);
      const len = p.getTotalLength();
      p.style.strokeDasharray = len;
      p.style.setProperty('--len', len);
      pairs.push([ha, hb, p, a, b]);
    });
  }
  layout();
  if (document.fonts) document.fonts.ready.then(() => { layout(); show(cur); });
  let cur = 0;
  function show(k) {
    pairs.forEach((p, j) => p.forEach((e) => e.classList.toggle('on', j === k)));
  }
  if (reduceMotion) { svg.classList.add('still'); return; }
  show(0);
  let timer = null;
  animateWhileVisible(svg, () => {
    if (!timer) timer = setInterval(() => { cur = (cur + 1) % pairs.length; show(cur); }, 2200);
  }, () => { clearInterval(timer); timer = null; });
})();
