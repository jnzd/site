// Decides whether a talk page shows its slides as cards (body.deck) and how big.
// The build puts this inline at the top of <body>, before any slide, so the
// browser lays the slides out once, as cards, and not first as plain text.
// talk.js calls it again when the window changes.
window.sizeDeck = () => {
  const STAGE_W = 960, STAGE_H = 540;
  // Wider than the stage on big windows, but always a whole card in view.
  const z = Math.min(1.4, (window.innerWidth - 200) / STAGE_W, (window.innerHeight - 150) / STAGE_H);
  const on = (window.innerWidth - 200) / STAGE_W >= 0.75 && z >= 0.6;
  document.body.classList.toggle('deck', on);
  document.documentElement.style.setProperty('--deck-z', z.toFixed(4));
};
window.sizeDeck();
// The first paint skips slides that are out of view (style.css), so the title
// does not wait for them. They are laid out right after it,
// or when talk.js runs, whichever comes first.
document.body.classList.add('loading');
try {
  new PerformanceObserver((list, seen) => {
    if (!list.getEntriesByName('first-contentful-paint').length) return;
    seen.disconnect();
    document.body.classList.remove('loading');
  }).observe({ type: 'paint', buffered: true });
} catch {}
