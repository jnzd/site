// PDF reader (a PDF's pages as images): page counter, arrow keys, #p12 opens page 12.
// Slides scroll sideways with the current one centred; pages of a document scroll down.
(() => {
  const n = document.querySelector('.count .n');
  const box = document.querySelector('.pages');
  const sheets = [...document.querySelectorAll('.pages .sheet')];
  const wide = box.classList.contains('slides');
  const prev = document.querySelector('.deck-nav [data-go="-1"]');
  const next = document.querySelector('.deck-nav [data-go="1"]');
  let cur = -1, queued = false;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let aim = null, aimTimer; // the slide a smooth scroll is on its way to

  // Closing goes back to the page the reader was opened from (the home page,
  // the talk, the thesis); opened directly, it goes to the talk or thesis.
  const closeLink = document.querySelector('.reader-close');
  const cameFromSite = (() => { try { return document.referrer && new URL(document.referrer).origin === location.origin && !document.referrer.startsWith(location.href.split('#')[0]); } catch { return false; } })();
  function close() {
    if (cameFromSite && history.length > 1) history.back();
    else if (closeLink) location.href = closeLink.href;
  }
  closeLink?.addEventListener('click', (e) => { if (cameFromSite) { e.preventDefault(); close(); } });

  function current() {
    if (wide) {
      const mid = box.getBoundingClientRect().left + box.clientWidth / 2;
      let best = 0, d = Infinity;
      sheets.forEach((s, i) => { const r = s.getBoundingClientRect(), x = Math.abs(r.left + r.width / 2 - mid); if (x < d) { d = x; best = i; } });
      return best;
    }
    const mid = window.innerHeight / 2;
    let c = 0;
    sheets.forEach((s, i) => { if (s.getBoundingClientRect().top <= mid) c = i; });
    return c;
  }
  function update() {
    queued = false;
    const c = current();
    if (c === aim) aim = null;
    if (c === cur) return;
    sheets[cur]?.classList.remove('cur');
    cur = c;
    sheets[cur].classList.add('cur');
    n.textContent = cur + 1;
    if (prev) { prev.disabled = cur === 0; next.disabled = cur === sheets.length - 1; }
    // (Not on arrival: an address with a # makes the first Tab press do nothing.)
    if (cur || location.hash) history.replaceState(null, '', '#p' + (cur + 1));
  }
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(update); } };
  (wide ? box : window).addEventListener('scroll', queue, { passive: true });
  // A phone also resizes the window when its address bar slides away while
  // scrolling: only a new width moves the pages of a document.
  let width = window.innerWidth;
  window.addEventListener('resize', () => {
    if (!wide && window.innerWidth === width) return;
    width = window.innerWidth;
    go(cur, 'instant');
  });
  window.addEventListener('hashchange', () => { const p = fromHash(); if (p) go(p - 1, 'instant'); });

  function go(i, behavior = 'smooth') {
    i = Math.max(0, Math.min(sheets.length - 1, i));
    // Full screen: no sliding, the next slide just appears (with a short fade).
    if (document.body.classList.contains('full') || still.matches) behavior = 'instant';
    clearTimeout(aimTimer);
    aim = wide && behavior === 'smooth' ? i : null;
    if (aim !== null) aimTimer = setTimeout(() => { aim = null; }, 1000);
    sheets[i].scrollIntoView({ behavior, block: wide ? 'nearest' : 'start', inline: 'center' });
  }
  // From the slide being scrolled to, so quick presses each count.
  const step = (d, behavior) => go((aim ?? current()) + d, behavior);
  document.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    // Esc closes the reader and goes back to the page it came from.
    // (In full screen the browser takes Esc to leave full screen first.)
    if (e.key === 'Escape') { if (!document.fullscreenElement) close(); e.preventDefault(); return; }
    if (wide && (e.key === 'f' || e.key === 'F')) { full(); e.preventDefault(); return; }
    const keys = wide
      ? { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 1, ArrowUp: -1, PageDown: 1, PageUp: -1, ' ': 1, j: 1, k: -1 }
      : { ArrowRight: 1, ArrowLeft: -1, j: 1, k: -1 };
    if (wide && (e.key === 'Home' || e.key === 'End')) { go(e.key === 'Home' ? 0 : sheets.length - 1); e.preventDefault(); return; }
    const d = keys[e.key];
    if (!d) return;
    // On a focused link or button, space presses it.
    if (e.key === ' ' && document.activeElement?.closest('a, button')) return;
    step(e.shiftKey && e.key === ' ' ? -1 : d, wide ? 'smooth' : 'instant');
    e.preventDefault();
  });

  // F (or the button) shows the slides full screen, one at a time, like a presentation.
  function full() {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen?.().catch(() => {});
  }
  document.querySelector('.full-toggle')?.addEventListener('click', full);
  document.addEventListener('fullscreenchange', () => {
    const on = !!document.fullscreenElement;
    document.body.classList.toggle('full', on);
    const b = document.querySelector('.full-toggle');
    if (b) b.title = on ? 'Leave full screen (F or Esc)' : 'Full screen (F)';
    requestAnimationFrame(() => go(cur, 'instant'));
  });

  if (wide) {
    document.querySelector('.deck-nav').addEventListener('click', (e) => {
      const b = e.target.closest('[data-go]');
      if (!b) return;
      if (e.detail) b.blur();
      step(Number(b.dataset.go));
    });
    // Clicking a neighbour brings it to the centre.
    sheets.forEach((s, i) => s.addEventListener('click', () => { if (i !== cur) go(i); }));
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
    onSwipe((d) => step(d), () => true);
    // A mouse wheel (up and down) moves one slide at a time.
    let lock = 0;
    box.addEventListener('wheel', (e) => {
      if (Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return; // sideways: onSwipe
      e.preventDefault();
      if (Math.abs(e.deltaY) < 4 || e.timeStamp < lock) return;
      lock = e.timeStamp + 350;
      step(Math.sign(e.deltaY));
    }, { passive: false });
  }

  function fromHash() { return Number(location.hash.match(/^#p(\d+)$/)?.[1]) || 0; }
  if (fromHash()) go(fromHash() - 1, 'instant');
  update();
})();
