// Present mode for talk pages: shows the title and then one slide at a time,
// on a fixed 16:9 stage scaled to the window. Arrow keys, space and page keys move (on touch screens: swipe, or tap the right or left side); Esc leaves
// and returns to the slide in the article. ?present opens a page in it.
(() => {
  // Usually done already, right after the first paint (deck.js).
  document.body.classList.remove('loading');
  const slides = [document.querySelector('.hero'), ...document.querySelectorAll('.slide')];
  const start = document.querySelector('[data-present]');
  if (!start || slides.length < 2) return;

  const bar = document.createElement('div');
  bar.className = 'present-bar';
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', 'Slide controls');
  bar.innerHTML = '<button type="button" data-go="-1" aria-label="Previous slide">←</button>'
    + '<span class="count" aria-hidden="true"></span><span class="vh" aria-live="polite"></span>'
    + '<button type="button" data-go="1" aria-label="Next slide">→</button>'
    + '<button type="button" data-exit aria-label="Leave present mode (Esc)">Esc</button>';
  document.body.append(bar);
  const count = bar.querySelector('.count'), spoken = bar.querySelector('[aria-live]');
  // No Esc key on a touch screen: the button shows a cross there.
  if (matchMedia('(hover: none)').matches) bar.querySelector('[data-exit]').textContent = '✕';
  let i = -1;

  // The stage is 960x540; one scale for the window, the same for every slide.
  const STAGE_W = 960, STAGE_H = 540;
  // The stage takes the screen's shape: at least 960x540, taller on a squarer
  // screen (an iPad), wider on a wider one, so nothing is letterboxed away.
  const root = document.documentElement.style;
  function setScale() {
    const W = window.innerWidth, H = window.innerHeight;
    const scale = Math.min(W / STAGE_W, H / STAGE_H);
    root.setProperty('--scale', scale.toFixed(4));
    root.setProperty('--stage-w', (W / scale).toFixed(1) + 'px');
    root.setProperty('--stage-h', (H / scale).toFixed(1) + 'px');
  }

  // Every slide uses the same 960x540 stage, so titles never move. Content that
  // overflows it (down, or sideways inside a code block, table or formula) is
  // zoomed out just enough to fit: first only the big blocks (figures, code,
  // tables), and only if that is not enough, everything below the title.
  function overflows(el) {
    if (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1) return true;
    return [...el.querySelectorAll('pre, .table-scroll, .katex-display')].some((b) => b.scrollWidth > b.clientWidth + 1);
  }
  const TEXT = new Set(['H2', 'H3', 'P', 'UL', 'OL']);
  function shrink(el, parts) {
    const set = (z) => parts.forEach((p) => { p.style.zoom = z; });
    let lo = 0.4, hi = 1;
    for (let k = 0; k < 10; k++) {
      const mid = (lo + hi) / 2;
      set(mid);
      if (overflows(el)) hi = mid; else lo = mid;
    }
    set(lo);
    return !overflows(el);
  }
  // Measured from what is drawn, not from scrollHeight, so it holds in every
  // browser (Safari reports zoomed content differently).
  function spills(el) {
    const r = el.getBoundingClientRect(), cs = getComputedStyle(el), k = r.width / el.offsetWidth;
    const bottom = r.bottom - parseFloat(cs.paddingBottom) * k * 0.5 + 1;
    return [...el.children].some((c) => c.getBoundingClientRect().bottom > bottom);
  }
  // Last resort, when zooming parts was not enough: lay the slide out on a
  // bigger stage and scale all of it down, title included.
  function fitWhole(el) {
    el.style.removeProperty('--fit');
    for (let k = 0; k < 4 && (overflows(el) || spills(el)); k++) {
      const h = el.scrollHeight, c = el.clientHeight;
      const f = Math.max(0.4, Math.min(0.97, (Number(el.style.getPropertyValue('--fit')) || 1) * c / Math.max(h * 1.03, c * 1.03)));
      el.style.setProperty('--fit', f.toFixed(4));
    }
  }
  function fit(el) {
    el.style.removeProperty('--fit');
    fitParts(el);
    if (overflows(el) || spills(el)) fitWhole(el);
  }
  function fitParts(el) {
    const body = [...el.children].filter((c) => c.tagName !== 'H3' && !c.classList.contains('notes'));
    body.forEach((c) => { c.style.zoom = ''; });
    if (!overflows(el)) return;
    const blocks = body.filter((c) => !TEXT.has(c.tagName) || c.querySelector('pre, figure, table, .katex-display'));
    if (blocks.length && shrink(el, blocks)) {
      // Not below 0.6 for blocks alone: then the text shrinks with them.
      if (Number(blocks[0].style.zoom) >= 0.6) return;
    }
    body.forEach((c) => { c.style.zoom = ''; });
    shrink(el, body);
  }

  // The keyboard and a screen reader follow to the slide's heading.
  function focusHeading(el) {
    const h = el.querySelector('h1, h2, h3') || el;
    h.tabIndex = -1;
    h.focus({ preventScroll: true });
  }

  function show(n) {
    n = Math.max(0, Math.min(slides.length - 1, n));
    if (slides[i]) slides[i].classList.remove('current');
    i = n;
    slides[i].classList.add('current');
    fit(slides[i]);
    // Images still loading (lazy) change the height: fit again when they arrive.
    const el = slides[i];
    el.querySelectorAll('img').forEach((im) => {
      if (im.complete) return;
      im.loading = 'eager';
      im.addEventListener('load', () => { if (el.classList.contains('current')) fit(el); }, { once: true });
    });
    count.textContent = `${i + 1} / ${slides.length}`;
    bar.querySelector('[data-go="-1"]').setAttribute('aria-disabled', i === 0);
    bar.querySelector('[data-go="1"]').setAttribute('aria-disabled', i === slides.length - 1);
    // Someone pressing the buttons with the keyboard stays on them and hears
    // the title of the slide; otherwise the focus moves to the slide itself.
    const onBar = bar.contains(document.activeElement);
    const title = slides[i].querySelector('h1, h2, h3')?.textContent.trim() || '';
    spoken.textContent = `Slide ${i + 1} of ${slides.length}${onBar && title ? ': ' + title : ''}`;
    if (!onBar) focusHeading(slides[i]);
  }

  function enter(from) {
    if (presenting()) return;
    // Start at the given slide, or at the slide currently on screen.
    let n = 0;
    if (typeof from === 'number') n = from;
    else {
      const y = window.innerHeight * 0.3;
      slides.forEach((s, k) => { if (s.getBoundingClientRect().top <= y) n = k; });
    }
    setScale();
    document.body.classList.remove('deck');
    document.body.classList.add('presenting');
    show(n);
    document.documentElement.requestFullscreen?.()
      // Left again before the browser had finished going full screen.
      .then(() => { if (!presenting()) document.exitFullscreen(); })
      .catch(() => {});
  }

  // The slide to return to in the article, until the window has settled.
  let back = null;
  const returnTo = (el) => el?.scrollIntoView({ behavior: 'instant', block: 'start' });
  // site.js looks up where the chapters start when the window is resized. It must
  // measure the article after deck() laid it out, and never one slide only.
  const remeasure = () => window.dispatchEvent(new Event('resize'));
  function exit() {
    const el = slides[i];
    document.body.classList.remove('presenting');
    slides.forEach((s) => s.classList.remove('current'));
    if (document.fullscreenElement) document.exitFullscreen?.();
    deck();
    remeasure();
    focusHeading(el);
    returnTo(el);
    // Leaving full screen resizes the window a moment later, which moves every slide.
    back = el;
    setTimeout(() => { back = null; }, 1000);
  }

  const presenting = () => document.body.classList.contains('presenting');
  start.addEventListener('click', () => enter());
  document.querySelectorAll('[data-present-from]').forEach((b) => b.addEventListener('click', () => enter(Number(b.dataset.presentFrom) - 1)));

  // Deck view: on a wide window every slide is shown as a card the width of the
  // stage, zoomed to fit the page; narrower windows get the slides as plain text.
  // (The page already chose one while loading, see deck.js.)
  const content = slides.slice(1);
  function deck() {
    if (presenting()) return;
    window.sizeDeck(); // deck.js, inline in the page
    // Cards (and the title) grow taller rather than shrink their content: no zoom outside present mode.
    slides.forEach((s) => { s.style.removeProperty('--fit'); [...s.children].forEach((c) => { c.style.zoom = ''; }); });
  }
  deck();

  // A Present button that stays in view once the title is scrolled away: it
  // glides from the title's Present button into the top-left corner, and back.
  const fab = document.createElement('button');
  fab.type = 'button';
  fab.className = 'present-fab';
  fab.innerHTML = start.innerHTML;
  fab.title = 'Present from the slide on screen (Esc leaves)';
  fab.addEventListener('click', () => enter());
  const nav = document.querySelector('.site-nav');
  if (nav) (nav.querySelector('.contents-button') || nav.querySelector('.site-name')).after(fab); else document.body.append(fab);
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  new IntersectionObserver(([e]) => {
    const show = !e.isIntersecting && e.boundingClientRect.top < 0;
    if (show === fab.classList.contains('show')) return;
    fab.classList.toggle('show', show);
    if (still) return;
    // A short glide between the title's button and the header; from at most
    // a little way off, so it never flies in from far away after a fast scroll.
    const r = start.getBoundingClientRect(), f = fab.getBoundingClientRect();
    const clamp = (v, m) => Math.max(-m, Math.min(m, v));
    const from = `translate(${clamp(r.left - f.left, 240)}px, ${clamp(r.top - f.top, 60)}px)`;
    fab.animate(show
      ? [{ transform: from, opacity: 0.6 }, { transform: 'none', opacity: 1 }]
      : [{ transform: 'none', opacity: 1 }, { transform: from, opacity: 0 }],
    { duration: show ? 200 : 150, easing: 'cubic-bezier(0.25, 0.9, 0.3, 1)' });
  }, { rootMargin: "-52px 0px 0px 0px" }).observe(start);
  bar.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    // After a mouse click the keys move the slides again, not this button.
    if (e.detail) b.blur();
    if (b.hasAttribute('data-exit')) exit(); else show(i + Number(b.dataset.go));
  });
  // A link to another slide (an agenda) goes to that slide.
  document.addEventListener('click', (e) => {
    const a = presenting() && e.target.closest?.('a[href^="#"]');
    if (!a) return;
    const target = document.getElementById(decodeURIComponent(a.hash.slice(1)));
    const n = target ? slides.findIndex((s) => s.contains(target)) : -1;
    if (n < 0) return;
    e.preventDefault();
    show(n);
  });
  document.addEventListener('keydown', (e) => {
    if (!presenting() || e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key;
    // On a focused link or button these keys press it.
    if ((k === 'Enter' || k === ' ') && document.activeElement?.closest('a, button, input, summary')) return;
    if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'].includes(k)) show(i + (e.shiftKey && k === ' ' ? -1 : 1));
    else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(k)) show(i - 1);
    else if (k === 'Home') show(0);
    else if (k === 'End') show(slides.length - 1);
    else if (k === 'Escape') exit();
    else return;
    e.preventDefault();
  });
  // A sideways two-finger swipe on a touchpad (or a sideways wheel) moves one
  // slide per swipe: the swipe's momentum does not carry on to further slides.
  // Taking the event also keeps the browser from going back a page.
  function onSwipe(step, active) {
    let acc = 0, last = -1e9, fired = false, firedAt = 0, peak = 0, trough = 0;
    window.addEventListener('wheel', (e) => {
      if (!active() || e.ctrlKey || Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      e.preventDefault();
      const d = e.deltaX * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1);
      // A pause ends a swipe. So does a new push while the old swipe's momentum
      // is still coming in (Windows sends it for seconds): once the momentum has
      // clearly slowed down, a sharp rise can only be the fingers again.
      const a = Math.abs(d);
      const again = fired && e.timeStamp - firedAt > 280 && trough < 0.45 * peak && a >= 12 && a > 2.5 * trough;
      if (e.timeStamp - last > 220 || again) { acc = 0; fired = false; peak = 0; }
      last = e.timeStamp;
      if (a > peak) { peak = a; trough = a; } else trough = Math.min(trough, a);
      if (fired) return;
      acc += d;
      if (Math.abs(acc) > 40) { fired = true; firedAt = e.timeStamp; step(Math.sign(acc)); }
    }, { passive: false });
  }
  onSwipe((d) => show(i + d), presenting);

  // Touch: swipe left or right, or tap the right or left part of the screen.
  let t0 = null;
  document.addEventListener('touchstart', (e) => {
    if (!presenting() || e.touches.length !== 1) { t0 = null; return; }
    const t = e.touches[0];
    t0 = { x: t.clientX, y: t.clientY, at: e.timeStamp };
  }, { passive: true });
  document.addEventListener('touchend', (e) => {
    if (!presenting() || !t0) return;
    const t = e.changedTouches[0], dx = t.clientX - t0.x, dy = t.clientY - t0.y;
    const from = t0; t0 = null;
    if (Math.abs(dx) > 40 && Math.abs(dx) > 1.5 * Math.abs(dy)) { show(i + (dx < 0 ? 1 : -1)); return; }
    if (Math.abs(dx) < 10 && Math.abs(dy) < 10 && e.timeStamp - from.at < 400) {
      if (e.target.closest('a, button, input, summary, [data-more], .present-bar')) return;
      show(i + (t.clientX < window.innerWidth / 3 ? -1 : 1));
      e.preventDefault();
    }
  });
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && presenting()) exit(); });
  window.addEventListener('resize', (e) => {
    if (!e.isTrusted) return; // from remeasure
    if (presenting()) { setScale(); fit(slides[i]); return; }
    deck();
    remeasure();
    if (back) returnTo(back);
  });
  document.fonts?.ready.then(() => { if (presenting()) fit(slides[i]); });
  if (new URLSearchParams(location.search).has('present')) enter();
})();
