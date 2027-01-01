// Builds every entry in entries/ (see entries/*/entry.json) into one static site in dist/.
//   node build.mjs          one-off build
//   node build.mjs --serve  build, watch for changes, serve on localhost
//
// An entry of type "thesis" is a LaTeX thesis from a submodule in content/, built
// to dist/<path>/; the talks it lists are built to dist/<talk.path>/ and link
// back to it.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { preprocess, katexMacros } from './lib/preprocess.mjs';
import { postprocess } from './lib/postprocess.mjs';
import { renderTalk } from './lib/talk.mjs';
import { renderHome } from './lib/home.mjs';
import { renderSlides } from './lib/slides.mjs';
import { icon } from './lib/icons.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const at = (...p) => path.join(root, ...p);
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const site = JSON.parse(fs.readFileSync(at('site.json'), 'utf8'));

// A relative link from the page at dist/<from>/ to dist/<to>/ (both without slashes at the ends).
export function rel(from, to) {
  const up = from ? from.split('/').map(() => '..') : [];
  const href = [...up, ...(to ? to.split('/') : [])].join('/');
  return href ? href + '/' : './';
}
const yearOf = (date) => (String(date || '').match(/\d{4}/) || [''])[0];
const rootOf = (p) => (p ? p.split('/').map(() => '../').join('') : '');

function loadEntries() {
  return fs.readdirSync(at('entries')).sort()
    .filter((d) => fs.existsSync(at('entries', d, 'entry.json')))
    .map((d) => ({ dir: at('entries', d), ...JSON.parse(fs.readFileSync(at('entries', d, 'entry.json'), 'utf8')) }));
}

// Links written from the site root ("/lex/talk/") become relative to the page.
const siteLink = (from, url) => (url.startsWith('/') ? rel(from, url.replace(/^\/|\/$/g, '')) : url);

function renderThesis(entry) {
  const src = at(entry.source);
  const from = (f) => path.join(entry.dir, f);
  const { tex, meta: texMeta, state } = preprocess(src, entry);
  const meta = { ...texMeta, ...(entry.meta || {}) };
  // pandoc drops \dj (đ) from author names, so hand it a patched copy of the bibliography.
  const bib = path.join(os.tmpdir(), `thesis-site-refs-${process.pid}-${path.basename(entry.dir)}.bib`);
  fs.writeFileSync(bib, fs.readFileSync(path.join(src, entry.bibliography), 'utf8').replace(/\{?\\dj\b\s*(\{\})?\}?/g, 'đ'));
  const raw = execFileSync('pandoc', [
    '-f', 'latex', '-t', 'html', '--katex', '--wrap=none', '--citeproc', '--bibliography', bib,
  ], { input: tex, cwd: src, encoding: 'utf8', maxBuffer: 1 << 28 });
  const macros = katexMacros(src, entry.macroFiles || [], entry.katexMacros || {});
  const referenceLinks = Object.fromEntries(Object.entries(entry.referenceLinks || {})
    .map(([k, links]) => [k, links.map((l) => ({ ...l, url: siteLink(entry.path, l.url) }))]));
  const { html, toc, warnings } = postprocess(raw, {
    state, macros, sourceDir: src, figuresDir: from('figures'), tikzFiles: entry.tikzFigures || [],
    bibliographyOrder: entry.bibliographyOrder || [],
    referenceLinks,
    referenceUpdates: entry.referenceUpdates || {},
    linkUpdates: entry.linkUpdates || {},
    inserts: (entry.inserts || []).map((x) => ({ after: x.after, before: x.before, html: fs.readFileSync(from(x.file), 'utf8') })),
    imageReplacements: entry.imageReplacements || {}, imageClasses: entry.imageClasses || {}, imageAlts: entry.imageAlts || {}, sortCitations: !!entry.sortCitations,
  });
  fs.rmSync(bib, { force: true });
  for (const w of warnings) console.warn(`warning (${entry.path}):`, w);

  const people = [meta.supervisor, meta.advisors].filter(Boolean).map((p) => `<span>${esc(p)}</span>`).join('');
  const byline = [
    meta.author && `<span class="author">${esc(meta.author)}</span>`,
    meta.date && `<span>${esc(meta.date)}</span>`,
  ].filter(Boolean).join('');
  // The thesis PDF is the main action; the rest are plain links (their full
  // titles show on hover).
  const pub = entry.publication;
  const actions = [
    entry.pdf && `<a class="button primary" href="${esc(entry.pdf)}" title="The thesis as submitted (PDF)">${icon('pdf')}Read the PDF</a>`,
    pub && `<a class="button" href="${esc(pub.url)}" title="${esc(pub.title)} (${esc(pub.venue)}), opens the publisher's page">${icon('external')}${esc(pub.label)}</a>`,
    entry.code && `<a class="button" href="${esc(entry.code)}" title="Source code">${icon('code')}Source</a>`,
    entry.playground && `<a class="button" href="${esc(rel(entry.path, entry.playground))}" title="Write Lex and read it back, in your browser">${icon('code')}Lex playground</a>`,
    // Every talk, by its short name, in the order entry.json lists them.
    ...(entry.talks || []).map((t) => `<a class="button" href="${esc(rel(entry.path, t.path))}" title="Talk: ${esc(t.title)}">${icon('talk')}${esc(t.short || t.title)}</a>`),
    entry.errata && `<a class="button" href="errata/" title="Known mistakes in the submitted text, with corrections">${icon('list')}Errata</a>`,
  ].filter(Boolean).join('');

  const page = fillTemplate({
    lang: 'en', title: meta.title, subtitle: entry.subtitle || '', description: entry.subtitle || meta.title,
    author: meta.author, institution: [meta.department, entry.institution].filter(Boolean).join(', '), date: meta.date,
    year: yearOf(meta.date), kind: entry.home?.kind || [meta.thesistype, entry.institution].filter(Boolean).join(', '),
    byline, people, actions, rail: renderRail(toc), railAttrs: 'aria-hidden="true"',
    siteHeader: siteHeader(rootOf(entry.path), contentsButton) + '\n' + renderContents(toc),
    heroVisual: entry.heroVisual ? fs.readFileSync(from(entry.heroVisual), 'utf8') : '', content: html,
    root: rootOf(entry.path), scripts: (entry.scripts || []).map((s) => `<script src="${esc(s)}" defer></script>`).join('\n'),
    bodyClass: 'thesis',
  });
  // Reference numbers as they appear on the thesis page, for the talks.
  const refs = {};
  [...html.matchAll(/<li id="ref-([^"]+)">/g)].forEach((m, i) => { refs[m[1]] = i + 1; });
  const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
  // Figure and table numbers ("Fig 2.3"), for {n} in talks' thesis links.
  const labels = {};
  for (const m of html.matchAll(/<figure[^>]*\sid="([^"]+)"[\s\S]*?<span class="label">([^<]+)<\/span>/g)) labels[m[1]] = m[2].trim();
  return { page, toc, refs, ids, labels, meta, macros };
}

// The shared header names the site and links home; every page gets it.
function siteHeader(rootHref, extra = '') {
  return `<nav class="site-nav" aria-label="Site"><a class="site-name" href="${esc(rootHref || './')}">${esc(site.name)}</a>${extra}</nav>`;
}

function fillTemplate(fill) {
  fill = { siteHeader: siteHeader(fill.root), siteName: site.name, ...fill };
  // One pass, so a "{{x}}" inside the content (LaTeX has them) is left alone.
  return fs.readFileSync(at('theme', fill.template || 'template.html'), 'utf8')
    .replace(/\{\{\{(\w+)\}\}\}|\{\{(\w+)\}\}/g, (_, raw, text) => (raw ? fill[raw] ?? '' : esc(fill[text] ?? '')));
}

// The contents menu of a thesis or talk: a popover, so Esc and a click outside close it
// without any script. site.js marks the current section and closes it on a click.
const contentsButton = `<button type="button" class="contents-button" popovertarget="contents">Contents</button>`;
function renderContents(toc) {
  let html = '', depth = 0;
  for (const s of toc) {
    const level = Math.min(s.level || 1, depth + 1);
    if (level > depth) html += '<ul>';
    else html += '</li>' + '</ul></li>'.repeat(depth - level);
    depth = level;
    html += `<li><a href="#${esc(s.id)}"><span class="num">${esc(s.num || '')}</span> <span>${esc(s.text)}</span></a>`;
  }
  return `<nav class="contents" id="contents" popover aria-label="Contents">${html}${'</li></ul>'.repeat(depth)}</nav>`;
}

// A ring for each chapter, like the years on the landing page, with the names
// on hover. It is for the mouse only: the contents menu lists the same links,
// and passing them all twice would be tedious with a keyboard.
function renderRail(toc) {
  return toc.filter((s) => (s.level || 1) === 1).map((s) =>
    `<a href="#${esc(s.id)}" tabindex="-1"><span class="name">${esc(s.text)}</span></a>`).join('');
}

// A talk (see lib/talk.mjs) becomes dist/<talk.path>/index.html, linked to its thesis.
function renderTalkPage(talk, entry, thesis) {
  const figuresDir = talk.figures ? at('entries', talk.figures) : path.join(entry.dir, 'figures');
  const { html, toc, warnings } = renderTalk(fs.readFileSync(at('entries', talk.source), 'utf8'), {
    macros: thesis.macros, thesisToc: thesis.toc, thesisRefs: thesis.refs,
    thesisIds: thesis.ids, thesisLabels: thesis.labels, figuresDir, thesisHref: rel(talk.path, entry.path),
  });
  for (const w of warnings) console.warn(`warning (${talk.path}):`, w);
  const actions = [
    `<button class="button primary" type="button" data-present title="Present full screen; arrows move, Esc leaves">${icon('play')}Present</button>`,
    `<a class="button" href="${esc(rel(talk.path, entry.path))}" title="The thesis this talk is about">${icon('book')}${esc(talk.thesisLabel || 'Read the thesis')}</a>`,
    talk.slides && `<a class="button" href="slides/" title="The slides as given in the talk">${icon('slides')}Original slides</a>`,
    // The other talks, by their short name ("Thesis talk", "Practical-work talk").
    ...(entry.talks || []).filter((t) => t.path !== talk.path).map((t) => `<a class="button" href="${esc(rel(talk.path, t.path))}" title="Talk: ${esc(t.title)}">${icon('talk')}${esc(t.short || t.title)}</a>`),
  ].filter(Boolean).join('');
  const byline = [
    `<span class="author">${esc(thesis.meta.author)}</span>`,
    talk.date && talk.date !== yearOf(talk.date) && `<span>${esc(talk.date)}</span>`,
  ].filter(Boolean).join('');
  const r = rootOf(talk.path);
  return fillTemplate({
    lang: 'en', title: talk.title, subtitle: talk.subtitle || '', description: talk.subtitle || talk.title,
    author: thesis.meta.author, institution: entry.institution, date: talk.date,
    year: yearOf(talk.date), kind: talk.kind, byline, people: '', actions, rail: renderRail(toc), railAttrs: 'aria-hidden="true"',
    siteHeader: siteHeader(r, contentsButton) + '\n' + renderContents(toc),
    heroVisual: talk.heroVisual ? fs.readFileSync(at('entries', talk.heroVisual), 'utf8') : '', content: html,
    root: r, bodyClass: 'talk',
    bodyStart: `<script>\n${fs.readFileSync(at('theme/deck.js'), 'utf8')}</script>`,
    scripts: [`${r}talk.js`, ...(talk.scripts || [])].map((s) => `<script src="${esc(s)}" defer></script>`).join('\n'),
  });
}

// The known mistakes of a thesis (entry.errata, a fragment written like a talk:
// $math$ and data-thesis links work) become dist/<entry.path>/errata/index.html.
function renderErrataPage(entry, thesis) {
  const from = entry.path + '/errata';
  const { html, toc, warnings } = renderTalk(fs.readFileSync(path.join(entry.dir, entry.errata), 'utf8'), {
    macros: thesis.macros, thesisToc: thesis.toc, thesisRefs: thesis.refs,
    thesisIds: thesis.ids, thesisLabels: thesis.labels, figuresDir: path.join(entry.dir, 'figures'), thesisHref: '../',
  });
  for (const w of warnings) console.warn(`warning (${from}):`, w);
  for (const s of toc) s.num = ''; // its headings name the thesis's own chapters
  return fillTemplate({
    lang: 'en', title: 'Errata', subtitle: thesis.meta.title, description: `Known mistakes in “${thesis.meta.title}”, with corrections`,
    author: thesis.meta.author, institution: entry.institution, date: thesis.meta.date,
    byline: `<span class="author">${esc(thesis.meta.author)}</span><span>${esc([thesis.meta.thesistype, entry.institution].filter(Boolean).join(', '))}</span>`,
    actions: `<a class="button primary" href="../">${icon('book')}Read the thesis</a>`
      + (entry.pdf ? `<a class="button" href="../${esc(entry.pdf)}">${icon('pdf')}Read the PDF</a>` : ''),
    rail: renderRail(toc), railAttrs: 'aria-label="Sections"', content: html.replace(/ data-num="\d+"/g, ''), root: rootOf(from), bodyClass: 'thesis errata',
  });
}

function copyFonts(pkg, files, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const f of files) fs.copyFileSync(at('node_modules', pkg, f), path.join(dest, path.basename(f)));
}

async function build() {
  const started = Date.now();
  const dist = at('dist');
  fs.rmSync(dist, { recursive: true, force: true });
  fs.mkdirSync(dist, { recursive: true });

  // Links to the stylesheet and scripts carry a hash of their content, so a
  // browser fetches the new file after every change instead of a cached one.
  const shared = ['style.css', 'home.css', 'theme.js', 'site.js', 'home.js', 'talk.js', 'slides.js', 'favicon.svg', 'apple-touch-icon.png'];
  const hashOf = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').slice(0, 10);
  const stamps = Object.fromEntries(shared.map((f) => [f, hashOf(at('theme', f))]));
  const entries = loadEntries();
  // So do the entries' own scripts, wherever a page links them from.
  for (const e of entries) for (const f of e.public || []) if (f.endsWith('.js')) stamps[f] = hashOf(path.join(e.dir, f));
  const stamped = new RegExp(`(href|src)="((?:[\\w.-]+/)*)(${Object.keys(stamps).map((f) => f.replace(/\./g, '\\.')).join('|')})"`, 'g');
  // Every build gets an id; pages carry it and theme.js compares it with
  // version.json, so a page the browser kept from an older build reloads itself.
  const buildId = Date.now().toString(36);
  fs.writeFileSync(path.join(dist, 'version.json'), JSON.stringify({ build: buildId }) + '\n');
  // Cloudflare Web Analytics (no cookies), on every page, when site.json names a token.
  const beacon = site.analyticsToken ? `<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token": "${site.analyticsToken}"}'></script>\n` : '';
  const stamp = (html) => html.replace('</body>', beacon + '</body>').replace('<head>', `<head>\n<meta name="build" content="${buildId}">`).replace(stamped, (_, attr, r, f) => `${attr}="${r}${f}?v=${stamps[f]}"`);
  const write = (p, html) => {
    fs.mkdirSync(path.join(dist, p), { recursive: true });
    fs.writeFileSync(path.join(dist, p, 'index.html'), stamp(html));
  };

  const cards = [];
  for (const entry of entries.filter((e) => e.type === 'thesis')) {
    const out = path.join(dist, entry.path);
    fs.mkdirSync(out, { recursive: true });
    // Images the thesis includes (PDFs are replaced by their SVG twins).
    if (entry.assets) {
      for (const a of [].concat(entry.assets)) {
        fs.cpSync(path.join(at(entry.source), a), path.join(out, a), { recursive: true, filter: (f) => !f.endsWith('.pdf') });
      }
    }
    // Hand-made web assets of the entry (figures, scripts) are served next to its page.
    for (const d of entry.public || []) fs.cpSync(path.join(entry.dir, d), path.join(out, d), { recursive: true });
    const thesis = renderThesis(entry);
    write(entry.path, thesis.page);
    if (entry.errata) write(entry.path + '/errata', renderErrataPage(entry, thesis));
    cards.push({ entry, title: thesis.meta.title });
    for (const talk of entry.talks || []) {
      write(talk.path, renderTalkPage(talk, entry, thesis));
      for (const f of talk.public || []) fs.cpSync(at('entries', f), path.join(dist, talk.path, path.basename(f)), { recursive: true });
      if (talk.slides) await renderSlides({
        pdf: at(talk.slides), out: path.join(dist, talk.path, 'slides'),
        title: `${talk.title} · Original slides`, label: 'Original slides', back: '../', backLabel: 'Talk',
        links: [{ href: rel(talk.path + '/slides', entry.path), label: 'Thesis', title: 'Read the thesis', icon: 'book' }], root: rootOf(talk.path + '/slides'), stamp,
      });
    }
    if (entry.thesisPdf) await renderSlides({
      // From the thesis repo, or a copy under entries/ (without the signed declaration page).
      pdf: entry.thesisPdf.startsWith('entries/') ? at(entry.thesisPdf) : path.join(at(entry.source), entry.thesisPdf), out: path.join(out, 'pdf'), kind: 'page',
      title: `${thesis.meta.title} · PDF`, label: 'Thesis (PDF)', back: '../', backLabel: 'Web version',
      root: rootOf(entry.path + '/pdf'), stamp, archive: entry.pdfArchive,
    });
  }
  write('', renderHome({ site, cards, fillTemplate, esc, rel }));

  for (const f of shared) fs.copyFileSync(at('theme', f), path.join(dist, f));

  // Self-hosted fonts and KaTeX, so the site needs no third-party requests.
  fs.mkdirSync(path.join(dist, 'katex'), { recursive: true });
  fs.copyFileSync(at('node_modules/katex/dist/katex.min.css'), path.join(dist, 'katex/katex.min.css'));
  fs.cpSync(at('node_modules/katex/dist/fonts'), path.join(dist, 'katex/fonts'), {
    recursive: true, filter: (src) => !/\.(ttf|woff)$/.test(src),
  });
  copyFonts('@fontsource/ibm-plex-sans/files', [
    'ibm-plex-sans-latin-400-normal.woff2', 'ibm-plex-sans-latin-400-italic.woff2',
    'ibm-plex-sans-latin-600-normal.woff2', 'ibm-plex-sans-latin-600-italic.woff2',
  ], path.join(dist, 'fonts'));
  copyFonts('@fontsource/ibm-plex-mono/files', ['ibm-plex-mono-latin-400-normal.woff2'], path.join(dist, 'fonts'));
  if (site.cname) fs.writeFileSync(path.join(dist, 'CNAME'), site.cname + '\n');

  console.log(`built dist/ in ${Date.now() - started} ms`);
}

await build();

if (process.argv.includes('--serve')) {
  let timer;
  const rebuild = () => {
    clearTimeout(timer);
    timer = setTimeout(() => build().catch((e) => console.error(e.message)), 100);
  };
  for (const dir of [at('theme'), at('entries'), at('lib')]) fs.watch(dir, { recursive: true }, rebuild);
  fs.watch(at('content'), { recursive: true }, (_event, file) => {
    if (file && /\.(tex|bib)$/.test(file)) rebuild();
  });

  const types = {
    '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml',
    '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.pdf': 'application/pdf',
    '.woff2': 'font/woff2', '.json': 'application/json', '.mp4': 'video/mp4',
  };
  const port = Number(process.env.PORT) || 4321;
  http.createServer((req, res) => {
    let rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (rel.endsWith('/')) rel += 'index.html';
    const file = path.join(at('dist'), path.normalize(rel));
    if (!file.startsWith(at('dist')) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404).end('Not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  }).listen(port, () => console.log(`serving http://localhost:${port}`));
}
