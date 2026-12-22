// Lex playground: Lex (OCaml compiled to JavaScript) and Z3 (z3-solver, Wasm)
// both run in the page. Z3 is loaded only when a refinement needs it.
//
// `files` (name -> text) is the program; the editors write every change
// into it. It is saved in the browser per example, can be shared as a link,
// and is what Lex compiles.
const $ = (id) => document.getElementById(id);
const status = (s) => { $('status').textContent = s; };
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const phone = matchMedia('(max-width: 860px)');
// Large legal-text sources (formex / Akoma Ntoso XML) are sent along but not shown.
const shown = (f) => !f.endsWith('.xml');
const baseName = (f) => f.split('/').pop();
const sourceNames = () => Object.keys(files).filter(shown).sort((a, b) => (b === main) - (a === main));

let examples = {}, exampleKey = null, files = {}, main = null, current = null;

// Apple keyboards run with Cmd+Enter (CodeMirror's Mod), others with Ctrl+Enter.
const apple = /Mac|iPhone|iPad|iPod/.test(navigator.platform) || (navigator.userAgent.includes('Mac') && navigator.maxTouchPoints > 1);
if (apple) {
  document.querySelector('.shortcut .mod').textContent = '⌘';
  $('run').title = 'Run (⌘+Enter)';
}

// ---- Saved work ---------------------------------------------------------------
// Per example, what differs from it: { main, changed: {name: text}, removed: [name] }.
// A shared link carries the same, with the example it starts from (base).
const STORE = 'lex-playground-work';
let work = {};
try { work = JSON.parse(localStorage.getItem(STORE)) || {}; } catch {}
const SHARED = 'shared';
const baseOf = (key) => (key === SHARED ? work[SHARED]?.base : key);
function expand(rep, base) {
  const fs = { ...(examples[base]?.files || {}) };
  for (const f of rep?.removed || []) delete fs[f];
  Object.assign(fs, rep?.changed || {});
  return { files: fs, main: rep?.main && rep.main in fs ? rep.main : examples[base]?.main || Object.keys(fs)[0] };
}
function diff() {
  const base = examples[baseOf(exampleKey)] || { files: {}, main: null };
  const changed = {};
  for (const [f, t] of Object.entries(files)) if (base.files[f] !== t) changed[f] = t;
  const removed = Object.keys(base.files).filter((f) => !(f in files));
  return { main, changed, removed };
}
const isEdited = (rep) => Object.keys(rep.changed).length || rep.removed.length || rep.main !== examples[baseOf(exampleKey)]?.main;
let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  const rep = diff();
  if (exampleKey === SHARED) work[SHARED] = { ...work[SHARED], ...rep };
  else if (isEdited(rep)) work[exampleKey] = rep; else delete work[exampleKey];
  try { localStorage.setItem(STORE, JSON.stringify(work)); } catch {}
  renderExamples();
}
const saveSoon = () => { clearTimeout(saveTimer); saveTimer = setTimeout(save, 400); };
addEventListener('pagehide', save);

function renderExamples() {
  const keys = Object.keys(examples).concat(work[SHARED] ? [SHARED] : []);
  const label = (k) => (k === SHARED ? 'Shared program' : k) + (k !== SHARED && work[k] ? ' (edited)' : '');
  const sel = $('example');
  if (sel.options.length !== keys.length || [...sel.options].some((o, i) => o.value !== keys[i] || o.text !== label(keys[i])))
    sel.replaceChildren(...keys.map((k) => new Option(label(k), k)));
  sel.value = exampleKey;
  const edited = exampleKey === SHARED ? JSON.stringify(diff()) !== JSON.stringify(work.sharedLink || {}) : !!work[exampleKey];
  $('reset').disabled = !edited;
}

function openProgram(key) {
  exampleKey = key;
  const { files: fs, main: m } = expand(work[key], baseOf(key));
  files = fs; main = m; current = null;
  editor.reset();
  renderFiles();
  renderExamples();
  clearResult();
  autoCheck = !heavy();
  if (autoCheck) checkSoon(0);
  else if (lexLoaded) idleStatus();
}
$('example').onchange = () => { const key = $('example').value; save(); openProgram(key); };
$('reset').onclick = () => {
  if (exampleKey === SHARED) work[SHARED] = { ...work.sharedLink };
  else delete work[exampleKey];
  try { localStorage.setItem(STORE, JSON.stringify(work)); } catch {}
  openProgram(exampleKey);
};
// A large program (MiniTwit and the GDPR) takes seconds, during which Lex
// holds the page: it waits for Run. Small ones are checked as you type.
const heavy = () => Object.entries(files).filter(([f]) => shown(f)).reduce((n, [, t]) => n + t.length, 0) > 20000;

// ---- Share --------------------------------------------------------------------
const b64url = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64url = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
async function shareLink() {
  const rep = { base: baseOf(exampleKey), ...diff() };
  const code = b64url(await pipe(new TextEncoder().encode(JSON.stringify(rep)), new CompressionStream('deflate-raw')));
  return `${location.origin}${location.pathname}#p=${code}`;
}
async function readLink() {
  const m = location.hash.match(/^#p=([\w-]+)$/);
  if (!m) return null;
  history.replaceState(null, '', location.pathname + location.search);
  try {
    const rep = JSON.parse(new TextDecoder().decode(await pipe(unb64url(m[1]), new DecompressionStream('deflate-raw'))));
    if (!rep || typeof rep.changed !== 'object') return null;
    return { base: rep.base in examples ? rep.base : null, main: rep.main, changed: rep.changed, removed: rep.removed || [] };
  } catch (e) { console.warn('bad link', e); return null; }
}
$('share').onclick = async () => {
  save();
  const url = await shareLink();
  // Phones: the share sheet. Elsewhere: the clipboard.
  if (navigator.share && phone.matches) { try { await navigator.share({ url }); } catch {} return; }
  try { await navigator.clipboard.writeText(url); flash($('share'), 'Link copied'); }
  catch { prompt('Copy this link:', url); }
};

// ---- Editors ------------------------------------------------------------------
// Wide screens: one editor with a tab per file. Phones: every file in its own
// editor, one after another (the "stack"), each under a header.
let vimOn = false;
try { vimOn = localStorage.getItem('lex-vim') === '1'; } catch {}
function edited(name, text) {
  files[name] = text;
  saveSoon();
  checkSoon();
}
const allText = () => sourceNames().map((f) => files[f]).join('\n');
const editorOptions = () => ({ vimMode: $('vim').checked, onChange: edited, allText, onHelp: (id) => openReference(id), onDoc: (t) => showInDoc(t) });
const editor = LexEditor.createEditor($('source'), () => run(), { ...editorOptions(), vimMode: vimOn });
let stackEditors = new Map();
$('vim').checked = vimOn;
$('vim').onchange = () => {
  try { localStorage.setItem('lex-vim', $('vim').checked ? '1' : '0'); } catch {}
  editor.setVim($('vim').checked);
  for (const ed of stackEditors.values()) ed.setVim($('vim').checked);
};

const ICON = {
  more: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="3.5" cy="8" r="1.1"/><circle cx="8" cy="8" r="1.1"/><circle cx="12.5" cy="8" r="1.1"/></svg>',
  plus: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3v10M3 8h10"/></svg>',
  fold: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3.5 10.5 8 6 12.5"/></svg>',
  copy: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5.5 5.5h8v8h-8zM10.5 5.5v-3h-8v8h3"/></svg>',
  download: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.5v9M4.5 7 8 10.5 11.5 7M2 12.5V14.5h12v-2"/></svg>',
};
const el = (tag, props = {}, html) => { const e = Object.assign(document.createElement(tag), props); if (html) e.innerHTML = html; return e; };
function button(icon, label, onclick) {
  const b = el('button', { className: 'icon-button', title: label, onclick, type: 'button' }, ICON[icon]);
  b.setAttribute('aria-label', label);
  return b;
}

function renderFiles() {
  if (current === null || !(current in files)) current = main;
  // Tabs (wide screens).
  editor.show(current, files[current]);
  $('tabs').replaceChildren(...sourceNames().map((f) => {
    const b = el('button', { className: f === current ? 'active' : '', type: 'button', onclick: () => { current = f; renderFiles(); } });
    b.append(baseName(f));
    if (f === main) b.append(el('span', { className: 'main', textContent: 'main' }));
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-selected', String(f === current));
    const wrap = el('span', { className: 'tab' + (f === current ? ' active' : '') });
    wrap.append(b);
    if (f === current) wrap.append(button('more', `More for ${baseName(f)}`, (e) => fileMenu(e.currentTarget, f)));
    return wrap;
  }), button('plus', 'Add a file', (e) => addFileMenu(e.currentTarget)));
  $('tabs').lastChild.classList.add('add-file');
  applyProblems();
  if (phone.matches) buildStack();
}
// Phones: one editor per source file, main first.
const stackFolded = new Set();
function foldable(sec, id, label) {
  const fold = sec.querySelector('.fold');
  const set = (folded) => {
    sec.classList.toggle('folded', folded);
    fold.setAttribute('aria-expanded', String(!folded));
    fold.title = (folded ? 'Expand ' : 'Collapse ') + label;
    if (folded) stackFolded.add(id); else stackFolded.delete(id);
  };
  set(stackFolded.has(id));
  fold.onclick = () => set(!sec.classList.contains('folded'));
}
function stackSection(id, name, tools) {
  const sec = el('section', { className: 'stack-file' });
  const head = el('h3', { className: 'stack-head' });
  const fold = el('button', { className: 'fold', type: 'button' }, ICON.fold);
  fold.append(el('span', { textContent: name }));
  head.append(fold, ...tools);
  sec.append(head);
  foldable(sec, id, name);
  return sec;
}
function buildStack() {
  stackEditors = new Map();
  $('stack-src').replaceChildren(...sourceNames().map((f) => {
    const sec = stackSection('src:' + f, baseName(f), [button('more', `More for ${baseName(f)}`, (e) => fileMenu(e.currentTarget, f))]);
    if (f === main) sec.querySelector('.fold').append(el('span', { className: 'main', textContent: 'main' }));
    const box = el('div', { className: 'stack-ed' });
    sec.append(box);
    const ed = LexEditor.createEditor(box, () => run(), editorOptions());
    ed.show(f, files[f]);
    stackEditors.set(f, ed);
    return sec;
  }), el('div', { className: 'stack-add' }));
  const add = el('button', { className: 'button', type: 'button', onclick: (e) => addFileMenu(e.currentTarget) }, ICON.plus);
  add.append('Add a file');
  $('stack-src').lastChild.append(add);
  applyProblems();
}
// Crossing the phone width: the other set of editors takes over, from `files`.
phone.addEventListener('change', () => {
  if (phone.matches) buildStack();
  else { stackEditors = new Map(); $('stack-src').replaceChildren(); editor.reset(); renderFiles(); }
  renderOutput();
});

// ---- Files: add, rename, remove, main -----------------------------------------
// A small menu under the button that opened it.
let menu = null;
function closeMenu() { if (menu) { menu.remove(); menu = null; } }
document.addEventListener('pointerdown', (e) => { if (menu && !menu.contains(e.target)) closeMenu(); }, true);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenu(); });
function openMenu(anchor, build) {
  closeMenu();
  menu = el('div', { className: 'file-menu' });
  menu.setAttribute('role', 'menu');
  build(menu);
  document.body.append(menu);
  const r = anchor.getBoundingClientRect();
  const w = menu.offsetWidth;
  menu.style.top = `${r.bottom + scrollY + 4}px`;
  menu.style.left = `${Math.max(8, Math.min(r.left + scrollX, scrollX + innerWidth - w - 8))}px`;
  (menu.querySelector('input') || menu.querySelector('button'))?.focus();
}
const item = (label, onclick, cls = '') => el('button', { type: 'button', className: 'item ' + cls, textContent: label, onclick: () => { closeMenu(); onclick(); } });
function nameForm(m, { label, value, submit, hint }) {
  const form = el('form', { className: 'name-form' });
  const input = el('input', { value, spellcheck: false, autocapitalize: 'off', autocomplete: 'off' });
  input.setAttribute('aria-label', label);
  const note = el('p', { className: 'hint', textContent: hint || '' });
  const ok = el('button', { type: 'submit', className: 'button primary', textContent: label });
  form.append(input, ok, note);
  form.onsubmit = (e) => {
    e.preventDefault();
    const err = submit(input.value.trim());
    if (err) { note.textContent = err; note.classList.add('bad'); input.focus(); } else closeMenu();
  };
  m.append(form);
  // Select the name, not the extension.
  requestAnimationFrame(() => { const dot = value.lastIndexOf('.'); input.setSelectionRange(value.lastIndexOf('/') + 1, dot > 0 ? dot : value.length); });
}
function checkName(name, except) {
  if (!/^[\w-]+(\/[\w-]+)*\.(lex|rex)$/.test(name)) return 'A name like rules.lex or my_system.rex (letters, digits, _ and -).';
  if (name !== except && name in files) return `There is already a file ${name}.`;
  return null;
}
const dir = () => (main && main.includes('/') ? main.slice(0, main.lastIndexOf('/') + 1) : '');
function fileMenu(anchor, f) {
  openMenu(anchor, (m) => {
    if (f !== main) m.append(item('Make main file', () => { main = f; current = f; afterFilesChanged(); }));
    m.append(item('Rename…', () => openMenu(anchor, (m2) => nameForm(m2, {
      label: 'Rename', value: f, hint: 'Other files that import or refine it keep the old name.',
      submit: (to) => {
        if (to === f) return null;
        const err = checkName(to, f); if (err) return err;
        const next = {};
        for (const [k, v] of Object.entries(files)) next[k === f ? to : k] = v;
        files = next;
        editor.rename(f, to);
        if (main === f) main = to;
        if (current === f) current = to;
        afterFilesChanged();
        return null;
      },
    }))));
    if (sourceNames().length > 1) m.append(item(`Remove ${baseName(f)}`, () => {
      delete files[f];
      editor.forget(f);
      if (main === f) main = sourceNames()[0];
      if (current === f) current = main;
      afterFilesChanged();
    }, 'danger'));
  });
}
// A new file: a refinement of a .lex file when there is one to refine.
function addFileMenu(anchor) {
  const lexes = sourceNames().filter((f) => f.endsWith('.lex'));
  const rex = lexes.length && !sourceNames().some((f) => f.endsWith('.rex'));
  let n = 1, name;
  do name = dir() + (rex ? 'my_system' : 'rules') + (n > 1 ? n : '') + (rex ? '.rex' : '.lex'); while (name in files && ++n);
  openMenu(anchor, (m) => nameForm(m, {
    label: 'Add', value: name,
    hint: rex ? `A .rex file refines a .lex file, and becomes the main file.` : '.lex for a law, .rex for a system that refines one.',
    submit: (f) => {
      const err = checkName(f); if (err) return err;
      const refined = lexes.find((x) => x.endsWith('.lex'));
      files[f] = f.endsWith('.rex')
        ? `refine ${refined ? baseName(refined).replace(/\.lex$/, '') : 'law'}\n\n# The events of your system, and the rules that refine the law's.\n`
        : `law "${baseName(f).replace(/\.lex$/, '')}"\n\n`;
      if (f.endsWith('.rex') && main.endsWith('.lex')) main = f;
      current = f;
      afterFilesChanged();
      return null;
    },
  }));
}
function afterFilesChanged() {
  renderFiles();
  save();
  autoCheck = !heavy();
  checkSoon();
}

// ---- Z3, loaded on the first query --------------------------------------
let z3 = null;
const loaded = new Set();
const loadScript = (src) => loaded.has(src) ? Promise.resolve() : new Promise((ok, err) => {
  const s = document.createElement('script');
  s.src = src; s.onload = () => { loaded.add(src); ok(); }; s.onerror = () => { s.remove(); err(new Error('cannot load ' + src)); };
  document.head.append(s);
});
function loadZ3() {
  if (!z3) z3 = (async () => {
    if (!self.crossOriginIsolated) throw new Error('Z3 needs a cross-origin isolated page');
    const t = performance.now();
    status('Loading Z3 (first refinement check only)…');
    await loadScript('z3/z3-built.js');
    await loadScript('z3-glue.js');
    const { Z3 } = await window.z3Init();
    const ctx = Z3.mk_context(Z3.mk_config());
    console.log(`Z3 ready in ${Math.round(performance.now() - t)} ms`);
    return { Z3, ctx };
  })();
  // A failed load (say, the network dropped) is tried again on the next run.
  z3.catch(() => { z3 = null; });
  return z3;
}
async function solve(script) {
  const { Z3, ctx } = await loadZ3();
  const out = await Z3.eval_smtlib2_string(ctx, '(reset)\n' + script);
  const last = out.trim().split('\n').pop().trim();
  return ['sat', 'unsat'].includes(last) ? last : 'unknown';
}

// ---- Lex, on the page's main thread ----------------------------------------
// Lex asks Z3 synchronously, but Z3 in the browser answers asynchronously. So
// each query Lex has not seen yet is answered "unsat" (the usual outcome: the
// refinement holds) and remembered; after the run, Z3 checks those guesses,
// and only if one was wrong does Lex run again with the real answers.
// (Lex runs here rather than in a worker because a worker's stack is about
// half as deep, which is not enough for the larger examples.)
const answers = new Map();
let guessed = [];
self.lexZ3Check = (script) => {
  if (answers.has(script)) return answers.get(script);
  guessed.push(script);
  return 'unsat';
};

// Lex runs as JavaScript (js_of_ocaml). The WebAssembly build
// (wasm_of_ocaml) is not offered on the page: the choice means nothing to a
// visitor, and loading it crashes Safari's page process (iPad, 2026-11).
// ?engine=wasm loads it, for testing.
const wantWasm = new URLSearchParams(location.search).get('engine') === 'wasm';
let lexLoaded = false;
async function loadLex() {
  const e = wantWasm ? 'wasm' : 'js';
  const t = performance.now();
  status(`Loading Lex${e === 'wasm' ? ' (wasm)' : ''}…`);
  $('run').disabled = true;
  await loadScript(e === 'wasm' ? 'lexweb.bc.wasm.js' : 'lexweb.bc.js');
  for (let i = 0; typeof self.lexRun !== 'function'; i++) {
    if (i > 1000) throw new Error('Lex did not start');
    await new Promise((r) => setTimeout(r, 10));
  }
  lexLoaded = true;
  status(`Lex loaded${e === 'wasm' ? ' (wasm)' : ''} in ${Math.round(performance.now() - t)} ms`);
  $('run').disabled = false;
}
let assets = null;
async function runLex(mode) {
  assets ||= await (await fetch('lexdoc-assets.json')).json();
  const all = { ...assets, ...files };
  for (let pass = 1; ; pass++) {
    guessed = [];
    const r = self.lexRun(mode, main, Object.keys(all), Object.values(all), '5000');
    const res = { ok: r.ok, output: r.output, sig: r.sig || '', mfotl: r.mfotl || '', log: r.log || '', smt: Array.from(r.smt, (q) => [q[0], q[1]]), passes: pass };
    if (!guessed.length) return res;
    let wrong = false;
    for (const [i, s] of guessed.entries()) {
      status(`Checking refinement with Z3 (${i + 1}/${guessed.length})…`);
      const a = await solve(s);
      answers.set(s, a);
      if (a !== 'unsat') wrong = true;
    }
    if (!wrong) return res;
    status('Z3 found a counterexample; running Lex again…');
  }
}

// ---- Problems: Lex's errors and warnings, placed in the source ---------------
// Lex reports "Type error at ./file.lex:49:8-25: message" (or 14:10-16:15
// across lines): 1-based lines, 0-based columns.
const AT = /^(?:(\w+) )?(error|warning)\b(?: at ([^\s:]+):(\d+):(\d+)-(?:(\d+):)?(\d+))?:?\s*([\s\S]*)$/i;
function fileOf(name) {
  name = name.replace(/^\.\//, '');
  if (name in files) return name;
  return Object.keys(files).find((f) => f.endsWith('/' + name) || name.endsWith('/' + f)) || null;
}
function parseProblem(text, severity) {
  // Some syntax errors escape Lex's parser without a place.
  if (/Parser\.MenhirBasics\.Error/.test(text))
    return { severity, kind: 'syntax error', message: 'Lex could not parse the program, and did not say where. Look at what you changed last; an unfinished rule at the end of a file is a common cause.' };
  const m = text.trim().match(AT);
  if (!m) return { severity, message: text.trim() };
  const [, kind, , file, line, col, endLine, endCol, message] = m;
  const p = { severity, kind: kind ? `${kind} ${m[2].toLowerCase()}` : m[2].toLowerCase(), message: message.trim() };
  if (file && fileOf(file)) Object.assign(p, { file: fileOf(file), line: +line, col: +col, endLine: endLine ? +endLine : +line, endCol: +endCol });
  return p;
}
let problems = [];
function collectProblems(r, d) {
  const out = [];
  if (r && !r.ok) for (const block of r.output.trim().split(/\n\s*\n/)) if (block.trim()) out.push(parseProblem(block, 'error'));
  const log = (r?.log || '') + '\n' + (d?.log || '');
  for (const l of new Set(log.split('\n'))) if (/^Warning\b/.test(l)) out.push(parseProblem(l, 'warning'));
  return out;
}
function applyProblems() {
  const byFile = {};
  for (const p of problems) if (p.file) (byFile[p.file] ||= []).push(p);
  editor.setProblems(byFile);
  for (const ed of stackEditors.values()) ed.setProblems(byFile);
}
// Shows the place of a problem in its file.
function reveal(p) {
  if (phone.matches) {
    setView('source-pane');
    const ed = stackEditors.get(p.file);
    if (!ed) return;
    const sec = ed.view.dom.closest('.stack-file');
    if (sec.classList.contains('folded')) sec.querySelector('.fold').click();
    ed.reveal(p);
  } else {
    if (current !== p.file) { current = p.file; renderFiles(); }
    editor.reveal(p);
  }
}
// A list of problems; those with a place are links to it.
function problemList(list, cls) {
  const ul = el('ul', { className: cls });
  for (const p of list) {
    const li = el('li', { className: p.severity });
    if (p.file) {
      const a = el('button', { type: 'button', className: 'where', textContent: `${baseName(p.file)}:${p.line}`, onclick: () => reveal(p) });
      a.title = `Show ${p.file}, line ${p.line}`;
      li.append(a, ' ');
    }
    li.append(el('span', { textContent: (p.severity === 'error' && p.kind ? p.kind[0].toUpperCase() + p.kind.slice(1) + ': ' : '') + p.message }));
    ul.append(li);
  }
  return ul;
}

// ---- Output: name.sig and name.mfotl, as `lex -o name` writes them ------------
// The formula is laid out to fit the pane (LexEditor.formatMfotl); copy and
// download give Lex's own text. On a failed run: the errors, each a link to
// its place. Warnings go in a strip above either.
let lastResult = null, outFiles = [], outTab = 'mfotl', caseShown = false;
const hl = (s) => LexEditor.highlightMfotl(s);
// Characters that fit on a line of a box, in its monospace font.
let charWidth = 0;
function columns(box) {
  if (!charWidth) {
    const c = document.createElement('canvas').getContext('2d');
    c.font = getComputedStyle(box).font;
    charWidth = c.measureText('MMMMMMMMMM').width / 10 || 8;
  }
  const cs = getComputedStyle(box);
  const w = box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  return Math.max(36, Math.floor(w / charWidth) - 1);
}
function outHtml(f, box) {
  if (f.id === 'mfotl') return hl(LexEditor.formatMfotl(f.text, columns(box)));
  if (f.id === 'case') return esc(f.text)
    .replace(/\b(holds|HOLDS|OK|needed)\b/g, '<span class="tok-op">$1</span>')
    .replace(/\b(does not hold|DOES NOT HOLD|FAIL(?:ED)?|MISSING|defeated by)\b/g, '<span class="tok-kw">$1</span>');
  return hl(f.text);
}
function renderOutput() {
  const r = lastResult;
  const name = (main || 'lex').split('/').pop().replace(/\.\w+$/, '');
  const errs = problems.filter((p) => p.severity === 'error');
  outFiles = !r ? [] : r.ok
    ? [...(r.caseOut ? [{ id: 'case', name: 'Case evaluation', text: r.caseOut }] : []),
      { id: 'sig', name: name + '.sig', text: r.sig }, { id: 'mfotl', name: name + '.mfotl', text: r.mfotl }]
    : [{ id: 'errors', name: errs.length === 1 ? '1 error' : `${errs.length} errors`, text: r.output.trim() }];
  const warns = problems.filter((p) => p.severity === 'warning');
  $('warnings').hidden = !warns.length;
  $('warnings').replaceChildren(...(warns.length ? [problemList(warns, 'problems')] : []));
  const first = r?.caseOut ? 'case' : outFiles[outFiles.length - 1]?.id;
  if (r?.caseOut && !caseShown) { caseShown = true; outTab = 'case'; }
  if (!r?.caseOut) caseShown = false;
  if (phone.matches) renderStackOut(); else showOutTab(outFiles.some((f) => f.id === outTab) ? outTab : first);
}
function fileBody(f, box) {
  if (f.id === 'errors') { box.className = (box.className.replace(/\s*error\b/, '')) + ' error'; box.replaceChildren(problemList(problems.filter((p) => p.severity === 'error'), 'problems')); }
  else { box.classList.remove('error'); box.innerHTML = outHtml(f, box); }
}
function showOutTab(id) {
  outTab = id;
  const f = outFiles.find((x) => x.id === id);
  $('out-tabs').replaceChildren(...(outFiles.length ? outFiles.map((x) => {
    const b = el('button', { type: 'button', className: x.id === id ? 'active' : '', textContent: x.name, onclick: () => showOutTab(x.id) });
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-selected', String(x.id === id));
    return b;
  }) : [el('span', { className: 'pane-title', textContent: 'MFOTL' })]));
  $('out-tools').hidden = !f || f.id === 'errors';
  if (f) fileBody(f, $('output')); else $('output').replaceChildren();
}
const copyText = async (b, text) => { try { await navigator.clipboard.writeText(text); flash(b, 'Copied'); } catch { flash(b, 'Copy failed'); } };
$('out-copy').onclick = () => copyText($('out-copy'), outFiles.find((x) => x.id === outTab).text);
$('out-download').onclick = () => { const f = outFiles.find((x) => x.id === outTab); lexSaveHtml(f.text + '\n', f.name, 'text/plain'); };
// Phones: the output files one after another, each foldable.
function renderStackOut() {
  $('stack-out').replaceChildren(...outFiles.map((f) => {
    const tools = f.id === 'errors' ? [] : [button('copy', `Copy ${f.name}`, (e) => copyText(e.currentTarget, f.text)),
      button('download', `Download ${f.name}`, () => lexSaveHtml(f.text + '\n', f.name, 'text/plain'))];
    const sec = stackSection('out:' + f.id, f.name, tools);
    const box = el('pre', { className: 'stack-pre' });
    sec.append(box);
    // Measure once the box is in the page.
    requestAnimationFrame(() => fileBody(f, box));
    return sec;
  }));
}
// Re-lay the formula when the pane changes width.
let lastCols = 0;
new ResizeObserver(() => {
  const box = phone.matches ? $('stack-out') : $('output');
  if (!box.clientWidth) return;
  const c = columns(box);
  if (c !== lastCols) { lastCols = c; if (lastResult?.ok) renderOutput(); }
}).observe($('output-pane'));
function flash(b, text) {
  const t = b.title;
  b.title = text; b.classList.add('done');
  b.dataset.flash = text;
  setTimeout(() => { b.title = t; b.classList.remove('done'); delete b.dataset.flash; }, 1400);
}

// Lexdoc styles: extra style sheets laid over Lex's own (see web/lexdoc/).
// base.css (layout fixes) and print.css (paper) apply to every style.
// Bootstrap and jQuery, which Lexdoc pages load from a CDN, come from the
// playground itself (vendor/), so nothing depends on a third-party server.
// Every style has a light and a dark version and follows the page's theme.
const DOC_STYLES = { lexdoc: ['lexdoc/original.css'], site: ['theme.css', 'lexdoc/site.css'], statute: ['lexdoc/statute.css'] };
const DOC_BACKGROUND = { lexdoc: ['#fff', '#15171a'], site: ['var(--panel)', 'var(--panel)'], statute: ['#fbfaf6', '#1a1916'] };
const pageDark = () => { const t = document.documentElement.dataset.theme; return t ? t === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches; };
const BOOTSTRAP = /<link href="https:\/\/cdn\.jsdelivr\.net\/npm\/bootstrap@[^"]*"[^>]*>/;
const JQUERY = /<script src="https:\/\/cdn\.jsdelivr\.net\/npm\/jquery@[^"]*"><\/script>/;
let lastDoc = null;
try { const s = localStorage.getItem('lexdoc-style'); if (s in DOC_STYLES) $('docstyle').value = s; } catch {}
const withTheme = (html, extra = '') => {
  const theme = document.documentElement.dataset.theme;
  return html.replace('<html lang="en">', `<html lang="en"${theme ? ` data-theme="${theme}"` : ''}${extra}>`);
};
function renderDoc() {
  if (lastDoc === null) return;
  const style = $('docstyle').value;
  const links = ['lexdoc/base.css', ...DOC_STYLES[style], 'lexdoc/print.css'].map((h) => `<link rel="stylesheet" href="${h}">`).join('');
  $('doc').style.background = DOC_BACKGROUND[style][pageDark() ? 1 : 0];
  $('doc').srcdoc = withTheme(lastDoc)
    .replace(BOOTSTRAP, '<link rel="stylesheet" href="vendor/bootstrap.min.css">')
    .replace(JQUERY, '<script src="vendor/jquery.min.js"></script>')
    .replace('</head>', links + '</head>')
    .replace('</body>', '<script src="lexdoc/tap.js"></script></body>');
}
$('docstyle').onchange = () => {
  try { localStorage.setItem('lexdoc-style', $('docstyle').value); } catch {}
  renderDoc();
};
// Lexdoc follows the light/dark toggle.
new MutationObserver(() => renderDoc())
  .observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

// ---- Lexdoc full-size, print and download --------------------------------
// One self-contained page: every style (switchable from a bar on top),
// Bootstrap, jQuery and the site fonts inlined, so it also works as a
// downloaded file, offline.
const fetchText = async (u) => (await fetch(u)).text();
async function inlineFonts(css) {
  for (const [m, f] of [...css.matchAll(/url\((fonts\/[^)]+\.woff2)\)/g)]) {
    const b = new Uint8Array(await (await fetch(f)).arrayBuffer());
    let bin = ''; for (let i = 0; i < b.length; i += 0x8000) bin += String.fromCharCode(...b.subarray(i, i + 0x8000));
    css = css.replace(m, `url(data:font/woff2;base64,${btoa(bin)})`);
  }
  return css;
}
let standaloneParts = null;
async function standaloneDoc({ print = false } = {}) {
  standaloneParts ||= (async () => {
    const styleTag = async (name, files) => `<style data-style="${name}">${(await Promise.all(files.map(async (f) => inlineFonts(await fetchText(f))))).join('\n')}</style>`;
    return {
      bootstrap: `<style>${await fetchText('vendor/bootstrap.min.css')}</style>`,
      jquery: `<script>${(await fetchText('vendor/jquery.min.js')).replace(/<\/script/gi, '<\\/script')}</script>`,
      styles: `<style>${await fetchText('lexdoc/base.css')}</style>`
        + (await Promise.all(Object.entries(DOC_STYLES).map(([k, fs]) => styleTag(k, fs)))).join('')
        + `<style>${await fetchText('lexdoc/print.css')}</style><style>${await fetchText('lexdoc/viewer.css')}</style>`,
      viewer: `<script>${await fetchText('lexdoc/save.js')}\n${await fetchText('lexdoc/viewer.js')}\n${await fetchText('lexdoc/tap.js')}</script>`,
    };
  })();
  const p = await standaloneParts;
  const title = (lastDoc.match(/<title>([^<]*)<\/title>/) || [, 'Lexdoc'])[1];
  const bar = `<div class="lex-viewer-bar" data-file="${docName()}"><span class="t">${title}</span>`
    + `<select aria-label="Style"><option value="site">Site style</option><option value="statute">Statute style</option><option value="lexdoc">Original style</option></select>`
    + `<button type="button" data-act="theme" title="Dark" aria-label="Dark"><svg class="moon" viewBox="0 0 16 16" aria-hidden="true"><path d="M13.5 9.8A5.8 5.8 0 0 1 6.2 2.5a5.8 5.8 0 1 0 7.3 7.3z"/></svg>`
    + `<svg class="sun" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="3"/><path d="M8 1v1.6M8 13.4V15M1 8h1.6M13.4 8H15M3 3l1.1 1.1M11.9 11.9 13 13M3 13l1.1-1.1M11.9 4.1 13 3"/></svg></button>`
    + `<button type="button" data-act="print" title="Print"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6V1.5h8V6M4 12H2V6h12v6h-2M4 9.5h8v5H4z"/></svg><span>Print</span></button>`
    + `<button type="button" data-act="pdf" title="Save as PDF (in the print dialog, choose Save as PDF)"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M9.5 1.5H3.5v13h9v-10zM9.5 1.5v3h3"/><path d="M5.5 9.5h5M5.5 12h3.5" /></svg><span>PDF</span></button>`
    + `<button type="button" data-act="download" title="Download as HTML"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.5v9M4.5 7 8 10.5 11.5 7M2 12.5V14.5h12v-2"/></svg><span>HTML</span></button></div>`;
  return withTheme(lastDoc, ` data-style="${$('docstyle').value}"${print ? ' data-print' : ''}`)
    .replace(BOOTSTRAP, () => p.bootstrap)
    .replace(JQUERY, () => p.jquery)
    .replace('</head>', () => p.styles + '</head>')
    .replace(/(<body[^>]*>)/, (m) => m + bar)
    .replace(/<\/html>\s*$/, () => p.viewer + '</html>');
}
const docName = () => (main || 'lex').split('/').pop().replace(/\.\w+$/, '') + '-lexdoc.html';
async function openDoc(print) {
  // Open the tab right away (browsers block pop-ups opened after an await).
  const w = window.open('', '_blank');
  const url = URL.createObjectURL(new Blob([await standaloneDoc({ print })], { type: 'text/html' }));
  if (w) w.location = url; else location.href = url;
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
$('doc-open').onclick = () => openDoc(false);
$('doc-print').onclick = () => openDoc(true);
$('doc-download').onclick = async () => lexSaveHtml(await standaloneDoc(), docName());

// ---- Results ------------------------------------------------------------------
let lastDocResult = null;
const DOC_HINT = 'Run Lex to see its Lexdoc here: the program as a document, each declaration and rule next to its reading.';
function showDoc() {
  const ok = lastDoc !== null;
  $('doc').hidden = !ok;
  $('doc-tools').hidden = !ok;
  $('doc-empty').hidden = ok;
  if (lastDocResult && !lastDocResult.ok)
    // Lexdoc can fail where MFOTL works (Lex's Lexdoc does not handle every refinement).
    $('doc-empty').textContent = 'Lex could not build Lexdoc for this program: ' + lastDocResult.output.trim().replace(/^Uncaught exception:\s*/, '');
  else if (!ok) $('doc-empty').textContent = lastResult ? 'No Lexdoc: fix the errors first.' : DOC_HINT;
}
function clearResult() {
  lastResult = lastDocResult = lastDoc = null;
  problems = [];
  applyProblems();
  renderOutput();
  showDoc();
  $('smt').hidden = $('lexlog').hidden = true;
  $('status').className = 'status';
}
const idleStatus = () => { $('status').className = 'status'; status('Press Run to compile. This program is large, so it is not checked as you type.'); };

function showResult(r, d, ms) {
  lastResult = r;
  lastDocResult = d;
  // On a phone, a dot on Output and Lexdoc in the section bar until seen.
  for (const l of jumpLinks) if (!l.classList.contains('current') && l.dataset.for !== 'source-pane') l.classList.add('fresh');
  lastDoc = d && d.ok ? d.output : null;
  if (lastDoc !== null) renderDoc();
  problems = collectProblems(r, d);
  applyProblems();
  const n = r.smt.length, errs = problems.filter((p) => p.severity === 'error').length;
  $('status').className = 'status ' + (r.ok ? 'ok' : 'bad');
  status((r.ok ? 'Compiled' : errs === 1 ? '1 error' : `${errs || 'Some'} errors`) + ` in ${ms} ms` +
         (n ? `, ${n} Z3 ${n === 1 ? 'query' : 'queries'}` : '') + (r.passes > 1 ? `, ${r.passes} passes` : ''));
  renderOutput();
  showDoc();
  $('smt').hidden = n === 0;
  // What else Lex printed while compiling (its compiler's debug lines).
  const debug = r.log.split('\n').filter((l) => l.trim() !== '' && !/^Warning\b/.test(l)).join('\n');
  $('lexlog').hidden = !debug;
  $('lexlog-text').textContent = debug;
  $('smt-list').replaceChildren(...r.smt.map(([s, a], i) => el('pre', { textContent:
    `; query ${i + 1}: Z3 answered ${a}` + (a === 'unsat' ? ' (the implication holds)' : a === 'sat' ? ' (counterexample exists)' : '') + '\n' + s })));
}

// ---- Running: by hand, and as you type --------------------------------------
// Programs without a refinement compile in a fraction of a second, so they are
// checked after each pause in typing. A refinement asks Z3 (seconds, and Lex
// holds the page meanwhile): only when Run is pressed.
let autoCheck = true, checkTimer = null, running = false, again = null;
function checkSoon(ms = 650) {
  clearTimeout(checkTimer);
  if (!autoCheck) {
    if (lexLoaded && lastResult) { $('status').className = 'status stale'; status('Edited since the last run: press Run to compile again.'); }
    return;
  }
  checkTimer = setTimeout(() => run({ auto: true }), ms);
}
async function run({ auto = false } = {}) {
  clearTimeout(checkTimer);
  if (!lexLoaded) return;
  if (running) { again = { auto: auto && (again?.auto ?? true) }; return; }
  running = true;
  $('run').disabled = true;
  // A check as you type is quick: no dimming, only the status line.
  if (!auto) document.body.classList.add('running');
  $('status').className = 'status running';
  status(auto ? 'Checking…' : 'Running Lex…');
  const t = performance.now();
  if (!auto) await showOutputPane();
  // Let the spinner paint before Lex takes over the page's thread.
  await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  try {
    const r = await runLex('mfotl');
    // Lexdoc from the same sources; Z3's answers are cached, so this is quick.
    const d = r.ok ? await runLex('doc') : null;
    // A case (case "…" with facts and claims): lex -mode case evaluates it.
    if (r.ok && /^\s*case\s+"/m.test(files[main])) r.caseOut = (await runLex('case')).output.trim();
    const ms = Math.round(performance.now() - t);
    showResult(r, d, ms);
    // Checking as you type stays on while it is quick and needs no Z3.
    autoCheck = !heavy() && r.smt.length === 0 && ms < 2000;
  } catch (e) {
    // Do not leave the previous program's output standing next to the error.
    clearResult();
    $('status').className = 'status bad';
    status(String(e));
  } finally {
    running = false;
    $('run').disabled = false;
    document.body.classList.remove('running');
    if (again) { const a = again; again = null; run(a); }
  }
}
$('run').onclick = () => run();

// ---- Phones: the section tabs ------------------------------------------------
// Source, Output and Lexdoc, one at a time, with the tabs on top and a round
// Run button at the bottom.
new MutationObserver(() => { $('run-mini').disabled = $('run').disabled; })
  .observe($('run'), { attributes: true, attributeFilter: ['disabled'] });
$('run-mini').onclick = () => run();
const jumpLinks = [...document.querySelectorAll('#jump a')];
const SECTIONS = ['source-pane', 'output-pane', 'lexdoc'];
let currentView = 'source-pane';
// Switching views never moves the tabs: if they were stuck to the top of the
// screen they stay there (and each view gets back its own scroll position);
// otherwise the page scrolls so they keep their place, also when the title
// above them (shown with the source only) comes or goes.
const viewScroll = {};
function barHome(bar) {
  let e = bar.previousElementSibling;
  while (e && !e.offsetHeight) e = e.previousElementSibling;
  return e ? e.getBoundingClientRect().bottom + scrollY : 0;
}
function setView(id) {
  const bar = $('jump'), y0 = scrollY, home0 = barHome(bar);
  viewScroll[currentView] = y0;
  currentView = id;
  for (const s of SECTIONS) $(s).classList.toggle('off-view', s !== id);
  for (const l of jumpLinks) l.classList.toggle('current', l.dataset.for === id);
  for (const l of jumpLinks) if (l.dataset.for === id) l.classList.remove('fresh');
  if (!phone.matches) return;
  const home = barHome(bar);
  // Room to scroll the tabs to the top even when this view is short.
  document.body.style.minHeight = `${home + innerHeight}px`;
  scrollTo(0, y0 >= home0 - 1 ? Math.max(home, viewScroll[id] ?? home) : y0 + home - home0);
  requestAnimationFrame(fitDoc);
}
setView('source-pane');
for (const l of jumpLinks) l.addEventListener('click', (e) => { if (phone.matches) { e.preventDefault(); setView(l.dataset.for); } });
phone.addEventListener('change', () => { if (!phone.matches) document.body.style.minHeight = ''; fitDoc(); });

// On a phone the Lexdoc frame takes the height of its document, so the page
// scrolls rather than a box inside it.
function fitDoc() {
  const f = $('doc');
  if (!phone.matches) { f.style.height = ''; return; }
  const d = f.contentDocument;
  if (d && d.documentElement) f.style.height = d.documentElement.scrollHeight + 'px';
}
$('doc').addEventListener('load', () => {
  fitDoc();
  try { new ResizeObserver(fitDoc).observe($('doc').contentDocument.body); } catch {}
});
// Run by hand on a phone: show the output, where the progress is.
async function showOutputPane() { if (phone.matches) setView('output-pane'); }

// ---- Between source and Lexdoc ------------------------------------------------
// Lexdoc lists the declarations and rules of the main file in order; events
// have ids (lex-event-Name), rules are matched by position, or by name when
// the counts differ (a file that includes others).
function docRules() {
  const d = $('doc').contentDocument;
  return d ? [...d.querySelectorAll('.lex-stmt-rule')] : [];
}
function docNode(t) {
  const d = $('doc').contentDocument;
  if (!d || lastDoc === null) return null;
  if (t.kind === 'event') return d.getElementById('lex-event-' + t.name);
  const src = LexEditor.declaredRules(files[t.file] || ''), doc = docRules();
  const r = src[t.index];
  if (t.file === main && src.length === doc.length) return doc[t.index];
  if (r && r.name) return doc.find((x) => x.querySelector('.lex-rule-label')?.textContent.trim().replace(/^"|"$/g, '') === r.name) || null;
  return null;
}
function showInDoc(t) {
  const node = docNode(t);
  if (!node) { status(lastDoc === null ? 'Run Lex first: Lexdoc is made on each run.' : 'Lexdoc does not show this one (it is not in the main file).'); return; }
  if (phone.matches) {
    setView('lexdoc');
    requestAnimationFrame(() => scrollTo({ top: $('doc').getBoundingClientRect().top + scrollY + node.getBoundingClientRect().top - $('jump').offsetHeight - 12, behavior: 'smooth' }));
  } else {
    $('lexdoc').scrollIntoView({ behavior: 'smooth', block: 'start' });
    node.scrollIntoView({ block: 'center' });
  }
  node.classList.remove('lex-jumped'); void node.offsetWidth; node.classList.add('lex-jumped');
}
// The other way: a small button on each rule and event in Lexdoc.
function sourceOf(stmt) {
  if (stmt.classList.contains('lex-stmt-event')) {
    const name = stmt.id.slice('lex-event-'.length);
    const re = new RegExp(`^\\s*(?:(?:causable|suppressable|observable|internal|functional)\\s+)*(?:event|predicate)\\s+${name}\\b`);
    for (const f of sourceNames()) {
      const i = files[f].split('\n').findIndex((l) => re.test(l));
      if (i >= 0) return { file: f, line: i + 1, col: 0, endCol: files[f].split('\n')[i].length - 1 };
    }
    return null;
  }
  const doc = docRules(), k = doc.indexOf(stmt), src = LexEditor.declaredRules(files[main]);
  let r = src.length === doc.length ? src[k] : null;
  const label = stmt.querySelector('.lex-rule-label')?.textContent.trim().replace(/^"|"$/g, '');
  if (!r && label) {
    for (const f of sourceNames()) {
      const x = LexEditor.declaredRules(files[f]).find((y) => y.name === label);
      if (x) return { file: f, line: x.line, col: 0, endCol: 3 };
    }
  }
  return r ? { file: main, line: r.line, col: 0, endCol: files[main].split('\n')[r.line - 1].length - 1 } : null;
}
function addSourceLinks() {
  const d = $('doc').contentDocument;
  if (!d) return;
  const style = d.createElement('style');
  style.textContent = `.lex-stmt-rule, .lex-stmt-event { position: relative; }
    .lex-to-source { position: absolute; top: .2rem; right: .2rem; z-index: 2; padding: .1rem .5rem; border: 1px solid currentColor;
      border-radius: 999px; background: transparent; color: inherit; opacity: .45; font: 11px/1.4 system-ui, sans-serif; cursor: pointer; }
    .lex-to-source:hover, .lex-to-source:focus-visible { opacity: 1; }
    @media print { .lex-to-source { display: none; } }`;
  d.head.append(style);
  for (const stmt of d.querySelectorAll('.lex-stmt-rule, .lex-stmt-event')) {
    if (!sourceOf(stmt)) continue;
    const b = d.createElement('button');
    b.type = 'button';
    b.className = 'lex-to-source';
    b.textContent = 'Source';
    b.title = 'Show this in the editor';
    b.onclick = (e) => { e.stopPropagation(); const p = sourceOf(stmt); if (p) { if (!phone.matches) $('source-pane').scrollIntoView({ behavior: 'smooth', block: 'start' }); reveal(p); } };
    stmt.append(b);
  }
}
$('doc').addEventListener('load', addSourceLinks);

// ---- Reference ---------------------------------------------------------------
// The syntax at a glance (LexEditor.SECTIONS), with search. Opened from the
// bar, or from a keyword's hover help in the editor, at its section.
let refBuilt = false;
function buildReference() {
  refBuilt = true;
  const body = $('ref-body');
  for (const x of LexEditor.SECTIONS) {
    const sec = el('section', { id: 'ref-' + x.id });
    sec.append(el('h3', { textContent: x.title }), el('p', {}, x.html));
    const code = el('div', { className: 'ref-code' });
    const pre = el('pre');
    pre.innerHTML = LexEditor.highlightLex(x.code);
    code.append(pre, button('copy', 'Copy the example', (e) => copyText(e.currentTarget, x.code)));
    sec.append(code, el('a', { className: 'ref-more', href: `${LexEditor.DOCS}/${x.doc}`, target: '_blank', rel: 'noopener', textContent: 'More in the Lex documentation' }));
    sec.dataset.text = (x.title + ' ' + x.html + ' ' + x.code).replace(/<[^>]+>/g, ' ').toLowerCase();
    body.append(sec);
  }
  body.append(el('p', { className: 'ref-none', hidden: true, textContent: 'Nothing found.' }),
    el('p', { className: 'ref-foot' }, `Condensed from the <a href="${LexEditor.DOCS}" target="_blank" rel="noopener">Lex reference manual</a>. In the editor, hover a keyword or an event for help, and type to complete names.`));
}
function filterReference() {
  const q = $('ref-search').value.trim().toLowerCase();
  let any = false;
  for (const sec of $('ref-body').querySelectorAll('section')) {
    const hit = !q || q.split(/\s+/).every((w) => sec.dataset.text.includes(w));
    sec.hidden = !hit;
    any ||= hit;
  }
  $('ref-body').querySelector('.ref-none').hidden = any;
}
function openReference(id) {
  if (!refBuilt) buildReference();
  const d = $('ref');
  if (!d.open) d.showModal();
  if (id) {
    $('ref-search').value = '';
    filterReference();
    const sec = $('ref-' + id);
    // Scroll the sheet only (scrollIntoView would move the page behind it too).
    $('ref-body').scrollTop = sec.offsetTop - $('ref-body').offsetTop - 8;
    sec.classList.add('flash');
    setTimeout(() => sec.classList.remove('flash'), 1200);
    $('ref-close').focus();
  } else if (!phone.matches) $('ref-search').focus();
}
$('ref-open').onclick = () => openReference();
$('ref-close').onclick = () => $('ref').close();
$('ref-search').oninput = filterReference;
// A click on the backdrop (outside the sheet) closes it.
$('ref').addEventListener('click', (e) => { if (e.target === $('ref')) $('ref').close(); });

// ---- Start ----------------------------------------------------------------------
(async () => {
  const res = await fetch('examples.json', { cache: 'no-store' });
  if (!res.ok) throw new Error(`cannot load the examples (HTTP ${res.status})`);
  examples = await res.json();
  const shared = await readLink();
  if (shared) {
    work[SHARED] = shared;
    work.sharedLink = { main: shared.main, changed: shared.changed, removed: shared.removed };
  }
  let open = shared ? SHARED : null;
  try { open ||= localStorage.getItem('lex-playground-open'); } catch {}
  if (!(open in examples) && open !== SHARED || (open === SHARED && !work[SHARED])) open = Object.keys(examples)[0];
  openProgram(open);
  if (shared) save();
  await loadLex();
  if (autoCheck) run({ auto: true }); else idleStatus();
})().catch((e) => { status(`Could not start: ${e.message}. Reload the page.`); console.error(e); });
addEventListener('pagehide', () => { try { localStorage.setItem('lex-playground-open', exampleKey); } catch {} });
// For the browser tests.
self.lexPlayground = { get editor() { return editor; }, get stackEditors() { return stackEditors; }, get files() { return files; } };
