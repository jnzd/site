// The landing page: a field of made-up emails judged by a rule the visitor
// picks (theme/home.js), then the works as a typographic list. Every thesis in
// entries/, every talk that is not about a thesis on the site, and a thesis's
// related paper is one work. Short names and texts come from entry.json ("home").
import fs from 'node:fs';
import { icon } from './icons.mjs';

const theme = (f) => fs.readFileSync(new URL(`../theme/${f}`, import.meta.url), 'utf8');

// The styles go into the page itself, so it can be drawn as soon as the HTML is
// there. style.css is for the whole site, so its rules for things this page does
// not have are left out: a selector stays only if every class, id and tag in it
// is a word somewhere in the page or its scripts (which add classes of their own).
function pageStyles(html) {
  const words = new Set(`${html} html head body ${theme('home.js')} ${theme('theme.js')}`.match(/[\w-]+/g));
  const inUse = (selector) => {
    let s = selector.replace(/\[[^\]]*\]/g, ''), before;
    do { before = s; s = s.replace(/::?[\w-]+(\([^()]*\))?/g, ''); } while (s !== before);
    return (s.match(/[\w-]+/g) || []).every((w) => words.has(w));
  };
  const trim = (css) => {
    let out = '';
    for (let i = 0; i < css.length;) {
      const open = css.indexOf('{', i);
      if (open < 0) break;
      let end = open + 1;
      for (let depth = 1; depth; end++) depth += css[end] === '{' ? 1 : css[end] === '}' ? -1 : 0;
      const head = css.slice(i, open).trim(), body = css.slice(open + 1, end - 1);
      i = end;
      if (head.startsWith('@media')) { const inner = trim(body); if (inner) out += `${head} {\n${inner}}\n`; }
      else if (head.startsWith('@') ? head === '@font-face' : head.split(/,(?![^()]*\))/).some(inUse)) out += `${head} {${body.replace(/\s+/g, ' ')}}\n`;
    }
    return out;
  };
  const plain = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');
  return trim(plain(theme('style.css'))) + plain(theme('home.css')).replace(/^\s+/gm, '');
}

// The rule on the field that shows a work's idea, by path. Works without one
// are listed without a drawing.
const RULE_OF = { 'lex-refinement': 2, 'monpoly-logging': 3 };
const year = (d) => (String(d || '').match(/\d{4}/) || [''])[0];

// One or two rows of 20 days that show each rule: '+' opt-in, '-' opt-out, 'o'
// email, 'x' email stopped, '!' violation reported, `hold` where the opt-in holds.
const SKETCH = {
  2: [{ row: '  +  o  x   o  x   o', hold: [[2, 19]] }],
  3: [{ row: '  +  o          !   ', hold: [[2, 12]], old: true }, { row: '       +       o  ! ', hold: [[7, 16]] }],
};
function sketch(n) {
  const p = 20, rows = SKETCH[n], at = 13;
  const g = rows.map(({ row, hold = [], old }, r) => {
    const y = r * p + p / 2;
    const marks = [...row].map((k, c) => {
      const x = c * p + p / 2, fade = old && c < at ? ' class="old"' : '';
      if (k === '+') return `<path${fade} d="M${x - 6} ${y}h12M${x} ${y - 6}v12" stroke-width="2.6"/>`;
      if (k === '-') return `<path${fade} d="M${x - 6} ${y}h12" stroke-width="2.6"/>`;
      if (k === 'o' || k === '!') return `<circle${k === '!' ? ' class="red"' : fade} cx="${x}" cy="${y}" r="7" stroke="none"/>`;
      if (k === 'x') return `<circle class="gone" cx="${x}" cy="${y}" r="6"/>`;
      return `<circle class="cell" cx="${x}" cy="${y}" r=".9" stroke="none"/>`;
    }).join('');
    return hold.map(([a, b]) => `<path${old ? ' class="old"' : ''} d="M${a * p + p / 2} ${y}H${b * p + p / 2}" stroke-width="1"/>`).join('') + marks;
  }).join('');
  return `<svg viewBox="0 0 400 ${rows.length * p}" aria-hidden="true">${g}${n === 3 ? `<path class="edge" d="M${at * p} 0v${rows.length * p}" stroke-width="3"/>` : ''}</svg>`;
}

// The practical work in one picture: a sentence of the GDPR, each phrase tied to
// the part of the Lex rule it became (as in the talk).
const kw = (s) => `<b class="tok-kw">${s}</b>`;
const tie = (law, code) => `<span class="tie"><span class="law">${law}</span><i></i><code>${code}</code></span>`;
const WEAVE = `<figure class="weave">
<span class="law">Personal data shall be</span>
${tie('<em>processed</em>', `${kw('rule whenever')}<br><span class="tok-fn">PersonalDataProcessing</span><wbr><span class="args">(ep, x, z)</span>`)}
${tie('<em>lawfully</em>,', `${kw('oblige')}<br><span class="tok-fn">lawfulness</span>(ep)`)}
${tie('<em>fairly</em> and in a', '<span class="tok-fn">fairness</span>(ep)')}
${tie('<em>transparent</em> manner', '<span class="tok-fn">transparency</span>(ep)')}
<span class="law">in relation to the data subject.</span>
<figcaption>GDPR, Article 5(1)(a), and the rule it becomes in Lex</figcaption>
</figure>`;
const FIGURE_OF = { 'lex/talk': WEAVE };

export function renderHome({ site, cards, fillTemplate, esc, rel }) {
  const works = [];
  for (const { entry, title } of cards) {
    const h = entry.home || {}, page = rel('', entry.path), talks = entry.talks || [];
    const own = talks.filter((t) => t.path.startsWith(entry.path + '/'));
    const pdf = entry.pdf && (/^https?:/.test(entry.pdf) ? entry.pdf : page + entry.pdf);
    works.push({
      id: entry.path, year: h.year, order: 1, title, short: h.short, href: page, kind: h.kind, text: h.text || entry.subtitle,
      links: [['Read the thesis', page], pdf && ['PDF', pdf], ...own.flatMap((t) => [['Talk', rel('', t.path)], t.slides && ['Original slides', rel('', t.path + '/slides')]])],
    });
    for (const t of talks.filter((t) => !own.includes(t))) works.push({
      id: t.path, year: year(t.date), order: 0, title: t.title, short: t.home?.short, href: rel('', t.path), kind: t.kind, text: t.home?.text || t.subtitle,
      links: [['Open the talk', rel('', t.path)], t.slides && ['Original slides', rel('', t.path + '/slides')]],
    });
    const p = entry.publication;
    if (p) works.push({ id: 'paper', year: year(p.venue), order: 2, title: p.title, short: p.short, href: p.url, external: true, kind: `Paper, ${p.venue.replace(/ \d{4}$/, '')}`, text: p.text || '', links: [['Read the paper', p.url]] });
  }
  for (const w of works) w.kind = w.kind.replace(/'/g, '’');
  works.sort((a, b) => b.year - a.year || b.order - a.order);
  const out = (w) => (w.external ? icon('external') : '');

  // On the first screen: every work, one tap away.
  const index = works.map((w) => `<li><a href="${esc(w.href)}"><span class="ix-year">${esc(w.year)}</span><span class="ix-kind">${esc(w.kind.replace(/, ETH Zurich$/, ''))}${out(w)}</span><span class="ix-title">${esc(w.title)}</span><span class="ix-short">${esc(w.short || w.title)}</span></a></li>`).join('\n    ');

  const list = works.map((w) => {
    const rule = RULE_OF[w.id];
    return `<li class="work" id="${esc(w.id.replace(/\W+/g, '-'))}">
  <p class="work-year">${esc(w.year)}</p>
  <h3><a href="${esc(w.href)}">${esc(w.title)}</a></h3>
  <div class="work-about"><p class="work-kind">${esc(w.kind)}</p><p>${esc(w.text)}</p></div>
  <p class="work-links">${w.links.filter(Boolean).map(([l, u]) => `<a href="${esc(u)}">${esc(l)}${out(w)}</a>`).join('')}</p>${FIGURE_OF[w.id] || ''}${rule ? `
  <a class="work-rule" href="#field" data-rule="${rule}">${sketch(rule)}<span>Try this rule on the field</span></a>` : ''}
</li>`;
  }).join('\n');

  // The rules: short name, the rule in plain words, what it means here, the work behind it.
  const from = (id, label, lead = 'From') => { const w = works.find((x) => x.id === id); return w ? ` ${lead} my <a href="${esc(w.href)}">${label}</a>.` : ''; };
  const rules = [
    ['No rule', 'Every email goes out.', 'Pick a rule to see which emails it stops.', ''],
    ['Opt-in', 'Marketing emails go only to people who opted in.', 'Opted in (+) and not out again since (−). Any other email is stopped before it goes out.', from('lex-refinement', 'master’s thesis')],
    ['Weekly limit', 'Only after an opt-in, and at most one email a week.', 'A refinement: one system makes the rule from the law stricter.', from('lex-refinement', 'master’s thesis', 'The idea is from')],
    ['Rule change', 'From the red line on, an opt-in lasts only 10 days.', 'The new monitor re-reads only the part of the past it needs. It stops nothing, it reports.', from('monpoly-logging', 'bachelor’s thesis', 'The idea is from')],
  ];
  // What the marks mean, by the rules they appear under.
  const key = [['012', 'k-sent', 'sent'], ['3', 'k-sent', 'allowed'], ['12', 'k-stop', 'stopped'], ['3', 'k-bad', 'reported'], ['123', 'k-line', 'opted in'], ['0123', 'k-dot', 'ticket email']];

  const content = `<script>document.documentElement.classList.add('js')</script>
<main class="lp">
<section class="poster" id="top" data-rule="1" aria-label="Introduction">
  <canvas aria-hidden="true"></canvas>
  <div class="top">
    <h1><span>Jonas</span> <span>Degelo</span></h1>
    <p class="role"><strong>${esc(site.tagline)}.</strong> ${esc(site.intro)}</p>
  </div>
  <ol class="index" aria-label="Works">
    ${index}
  </ol>
  <div class="side" id="field">
    <fieldset class="rules"><legend class="vh">Rule for the field of emails</legend>
${rules.map(([n], i) => `      <label><input type="radio" name="rule" value="${i}"${i === 1 ? ' checked' : ''}><span>${n}</span></label>`).join('\n')}
    </fieldset>
    <div class="says" aria-live="polite">
${rules.map(([, s, t, l], i) => `      <div data-says="${i}"${i === 1 ? ' class="on"' : ''}><p class="say">${s}</p><p class="mean">${t}${l}</p></div>`).join('\n')}
    </div>
    <fieldset class="brush"><legend>Add</legend>
      <label><input type="radio" name="brush" value="m" checked><span><i class="g-m"></i>Email</span></label>
      <label><input type="radio" name="brush" value="g"><span><i class="g-g"></i>Opt-in</span></label>
      <label><input type="radio" name="brush" value="w"><span><i class="g-w"></i>Opt-out</span></label>
    </fieldset>
  </div>
  <p class="caption">A ticket shop’s emails: one row per person, one column per day</p>
  <div class="plot" tabindex="0" role="application" aria-label="Field of emails: rows are people, columns are days. Arrow keys move, Enter adds an event." aria-describedby="tally"></div>
  <div class="under">
    <p class="days" aria-hidden="true"><span>Day 1</span><span class="last"></span></p>
    <input class="when" type="range" min="2" max="30" value="18" aria-label="Day on which the rule changes">
    <p class="key">${key.map(([r, c, t]) => `<span data-in="${r}"><i class="${c}"></i>${t}</span>`).join('')}</p>
    <div class="note"><p class="readout" aria-live="polite"></p><button type="button" class="reset" disabled>Remove mine</button></div>
  </div>
  <div class="count"><p class="tally" id="tally"></p></div>
  <div class="bar" aria-hidden="true"></div>
</section>
<section class="works" id="work" aria-labelledby="work-h">
  <h2 id="work-h">Theses, talks and a paper</h2>
  <ol>
${list}
  </ol>
</section>
</main>`;

  const siteHeader = `<nav class="site-nav lp-nav" aria-label="Site"><a class="site-name" href="#work">Work</a><a class="site-name" href="https://github.com/jnzd">GitHub</a></nav>`;
  return fillTemplate({
    template: 'home.html', lang: 'en', title: site.name, description: site.intro, content, root: '', siteHeader,
    styles: pageStyles(theme('home.html') + siteHeader + content),
  });
}
