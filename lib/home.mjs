// The landing page: a poster with the name and a small grid of made-up
// emails judged by a rule the visitor picks (theme/home.js), then the works in time.
// Every thesis in entries/, every talk that is not about a thesis on the site, and
// a thesis's paper is one work, with one link.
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

const year = (d) => (String(d || '').match(/\d{4}/) || [''])[0];

// The practical work in one picture: a sentence of the GDPR beside the Lex rule it
// became (as in the talk). A phrase and its part of the rule share a colour.
const same = (n, s) => `<b class="same-${n}">${s}</b>`;
const PAIR = `<div class="pair">
<figure><figcaption>GDPR, Article 5(1)(a)</figcaption>
<p>Personal data shall be ${same(1, 'processed')} ${same(2, 'lawfully')}, ${same(3, 'fairly')} and in a ${same(4, 'transparent')} manner in relation to the data subject.</p></figure>
<figure><figcaption>The same rule in Lex</figcaption>
<pre>rule whenever
  ${same(1, 'PersonalDataProcessing')}(ep, x, z)
oblige
  ${same(2, 'lawfulness')}(ep)
  ${same(3, 'fairness')}(ep)
  ${same(4, 'transparency')}(ep)</pre></figure>
</div>`;
// The master's thesis in the same form: what two words of the law come to mean in
// one system (the ticket shop Pretix, the case study of the thesis).
const REFINED = `<div class="pair">
<figure><figcaption>ePrivacy Directive, Article 13(1), in short</figcaption>
<p>Send ${same(1, 'advertising')} only to people who ${same(2, 'agreed')} to it.</p></figure>
<figure><figcaption>Refined for one ticket shop</figcaption>
<dl><dt>${same(1, 'advertising')}</dt><dd><span>${icon('mail')}email</span> <s><i class="vh">not </i>fax</s> <s><i class="vh">not </i>automated calls</s></dd>
<dt>${same(2, 'agreed')}</dt><dd><span>${icon('check')}opted in, not out since</span></dd></dl></figure>
</div>`;
const FIGURE_OF = { 'lex/talk': PAIR, 'lex-refinement': REFINED };

export function renderHome({ site, cards, fillTemplate, esc, rel }) {
  const works = [];
  for (const { entry, title } of cards) {
    const h = entry.home || {}, talks = entry.talks || [];
    works.push({ year: h.year, order: 1, icon: 'book', link: 'Read the thesis', title, href: rel('', entry.path), kind: h.kind, figure: FIGURE_OF[entry.path] });
    // Talks about a thesis are linked from its page.
    for (const t of talks.filter((t) => !t.path.startsWith(entry.path + '/'))) works.push({
      year: year(t.date), order: 0, icon: 'slides', link: 'See the slides', title: t.title, href: rel('', t.path), kind: t.kind.replace(/ talk\b/, ''), figure: FIGURE_OF[t.path],
    });
    const p = entry.publication;
    if (p) works.push({ year: year(p.venue), order: 2, icon: 'pdf', link: 'Read the paper', text: p.text, title: p.title, href: p.url, external: true, kind: `Paper, ${p.venue.replace(/ \d{4}$/, '')}` });
  }
  works.sort((a, b) => b.year - a.year || b.order - a.order);
  const list = works.map((w, i) => `<li class="work">
  <p class="work-year">${esc(w.year)}</p>
  <div class="work-body">
    <p class="work-kind">${esc(w.kind.replace(/'/g, '’'))}</p>
    <h3 id="work-${i}"><a href="${esc(w.href)}">${esc(w.title)}</a></h3>${w.text ? `
    <p class="work-text">${esc(w.text)}</p>` : ''}
    <a class="work-link" id="work-${i}-link" aria-labelledby="work-${i}-link work-${i}" href="${esc(w.href)}">${icon(w.icon)}${esc(w.link)}${w.external ? icon('external') : ''}</a>${w.figure || ''}
  </div>
</li>`).join('\n');

  // The rules, each an answer to the question above them.
  const rules = ['to everyone', 'to people who opted in', 'to them, at most once a week'];

  const content = `<script>document.documentElement.classList.add('js')</script>
<main class="lp">
<section class="poster" id="top" aria-label="Introduction">
  <canvas aria-hidden="true"></canvas>
  <div class="top">
    <h1><span>Jonas</span> <span>Degelo</span></h1>
    <p class="role">${esc(site.tagline)}</p>
  </div>
  <div class="lead" id="field">
    <h2>Send the newsletter</h2>
  </div>
  <div class="side">
    <fieldset class="rules"><legend class="vh">Send the newsletter</legend>
${rules.map((n, i) => `      <label><input type="radio" name="rule" value="${i}"${i === 1 ? ' checked' : ''}><span>${n}</span></label>`).join('\n')}
    </fieldset>
  </div>
  <p class="key"><span class="k-sent">${icon('mail')}<b class="sent"></b>sent</span><span class="k-stop">${icon('mail')}<b class="blocked"></b>blocked</span><span>${icon('check')}opted in</span><span>${icon('cross')}opted out</span></p>
  <div class="plot" role="grid" aria-label="Emails, by person and day"></div>
  <div class="under">
    <p class="days" aria-hidden="true"><span>Day 1</span><span class="last"></span></p>
    <p class="hint">Click a day to opt someone in or out.</p>
    <button type="button" class="reset" hidden>${icon('reset')}Reset</button>
    <p class="readout vh" aria-live="polite"></p>
  </div>
</section>
<section class="works" id="work" aria-labelledby="work-title">
  <h2 class="vh" id="work-title">Work</h2>
  <ol role="list">
${list}
  </ol>
</section>
</main>`;

  const siteHeader = `<nav class="site-nav lp-nav" aria-label="Site"><a class="site-name" href="#work">Work</a><a class="site-name" href="https://github.com/jnzd" aria-label="GitHub" title="GitHub">${icon('github')}</a></nav>`;
  return fillTemplate({
    template: 'home.html', lang: 'en', title: site.name, description: site.intro, content, root: '', siteHeader,
    styles: pageStyles(theme('home.html') + siteHeader + content),
  });
}
