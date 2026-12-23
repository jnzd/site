// Chapter line and reading progress.
// Scrolling only reads window.scrollY: heading positions are measured once
// (and again on resize or when fonts load), and only what changed is written.
(() => {
  const rail = document.querySelector('.rail');
  const bar = document.querySelector('.progress');
  const post = document.querySelector('.post');
  // The rail lists the chapters, the contents menu every section.
  const chapters = rail ? [...rail.querySelectorAll('a')] : [];
  const menu = document.getElementById('contents');
  const entries = menu ? [...menu.querySelectorAll('a')] : [];
  const targetOf = (a) => document.getElementById(decodeURIComponent(a.hash.slice(1)));
  const sections = entries.map(targetOf), heads = chapters.map(targetOf);
  let start = 0, span = 1;
  let tops = [], marks = [];  // where the sections and the chapters start in the document, px
  let shownCurrent = -1, shownChapter = -1, visible = null;

  // Measures everything first and writes afterwards, so the browser lays the
  // page out at most once per call.
  function layout() {
    const box = post.getBoundingClientRect(), sy = window.scrollY;
    start = box.top + sy;
    // (Not offsetHeight: it leaves out the zoom that wide screens put on <main>.)
    span = Math.max(1, box.height - window.innerHeight * 0.5);
    const top = (s) => s.getBoundingClientRect().top + sy;
    tops = sections.map(top);
    marks = heads.map(top);
    update();
  }

  // The last heading above a line in the document.
  const lastAbove = (list, y) => { let i = -1; while (i + 1 < list.length && list[i + 1] <= y) i++; return i; };

  function update() {
    const sy = window.scrollY, line = sy + window.innerHeight * 0.3;
    if (bar) bar.style.setProperty('--p', Math.min(1, Math.max(0, (sy + window.innerHeight * 0.25 - start) / span)).toFixed(4));
    const current = lastAbove(tops, line);
    if (current !== shownCurrent) {
      entries[shownCurrent]?.removeAttribute('aria-current');
      entries[current]?.setAttribute('aria-current', 'location');
      shownCurrent = current;
    }
    if (!rail) return;
    const show = sy > window.innerHeight * 0.5;
    if (show !== visible) { rail.classList.toggle('visible', show); visible = show; }
    // The rings are evenly spaced, so the line grows by one step a chapter.
    const chapter = lastAbove(marks, line), next = marks[chapter + 1];
    const part = chapter < 0 || next === undefined ? 0 : (line - marks[chapter]) / (next - marks[chapter]);
    rail.style.setProperty('--p', (Math.max(0, chapter + part) / Math.max(1, marks.length - 1)).toFixed(4));
    if (chapter === shownChapter) return;
    chapters.forEach((a, i) => { a.classList.toggle('passed', i <= chapter); a.classList.toggle('now', i === chapter); });
    shownChapter = chapter;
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
