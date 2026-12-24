// The source editor (CodeMirror 6) with Lex syntax highlighting, and a small
// highlighter for the MFOTL output. Bundled into editor.js by assemble.mjs.
// Keywords follow Lex's lexer (src/lexer.mll) and the VS Code grammar
// (vscode/lex/syntaxes/lex.tmGrammar.json). Colours come from the site theme's
// --code-* variables (playground.css): the site's warm palette.
import { EditorState, Compartment, Prec } from '@codemirror/state';
import { vim, Vim, getCM } from '@replit/codemirror-vim';
import { EditorView, ViewPlugin, keymap, lineNumbers, highlightActiveLine, highlightActiveLineGutter, drawSelection } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { linter, lintGutter, setDiagnostics } from '@codemirror/lint';
import { StreamLanguage, HighlightStyle, syntaxHighlighting, indentUnit, bracketMatching } from '@codemirror/language';
import { tags as t } from '@lezer/highlight';
import { autocompletion, completionKeymap, snippetCompletion, acceptCompletion } from '@codemirror/autocomplete';
import { hoverTooltip } from '@codemirror/view';
import { SECTIONS, WORDS, SNIPPETS, DOCS } from './reference.src.js';
export { SECTIONS, DOCS };

const words = (s) => new Set(s.split(/\s+/));
// Structure of a law: law "GDPR", article 6, paragraph 1, point a.
const SECTION = words('law title chapter section article paragraph point subpoint note');
// Statements and their modifiers.
const DECL = words('type is event predicate function functional variable rule replace whenever fix oblige permit '
  + 'constitute except scope import refine strengthen weaken assume by fulfilled lex rex formex akomaNtoso '
  + 'conditions effects exceptions scopes within before strictly after between excluded delaying if in the future past '
  + 'eventually always once suppressing causing and or not case enforceability include party judge precedent deny '
  + 'justified facts show');
const MODIFIER = words('causable suppressable observable transparently enforceable internal');
const TYPE = words('string int float bool time span money');
const TEMPORAL = words('NOT AND OR IMPLIES IFF EQUIV EXISTS FORALL SINCE UNTIL RELEASE TRIGGER NEXT PREV PREVIOUS '
  + 'GLOBALLY EVENTUALLY GLOBALLY_PAST HISTORICALLY ALWAYS ONCE LET IN SUM AVG MED CNT MIN MAX');
const CONST = words('true false');

const lex = StreamLanguage.define({
  name: 'lex',
  startState: () => ({ docstring: false }),
  token(stream, state) {
    if (state.docstring) {
      if (stream.skipTo('"""')) { stream.pos += 3; state.docstring = false; } else stream.skipToEnd();
      return 'docString';
    }
    if (stream.eatSpace()) return null;
    if (stream.match('"""')) { state.docstring = true; return 'docString'; }
    if (stream.peek() === '#') { stream.skipToEnd(); return 'comment'; }
    if (stream.match(/^r?"(?:[^"\\]|\\.)*"?/)) return 'string';
    if (stream.match(/^condition\[\d+\]/) || stream.match(/^\[\d+\]/)) return 'labelName';
    if (stream.match(/^-?\d+(?:\.\d*)?[smhd]?\b/)) return 'number';
    if (stream.match(/^(?:<-|->|<>|\*\*|[¬∧∨→↔∃∀○●□◊■⧫?])/)) return 'operator';
    const w = stream.match(/^[A-Za-z_][\w']*/);
    if (w) {
      const word = w[0];
      if (SECTION.has(word)) return 'heading';
      if (DECL.has(word)) return 'keyword';
      if (MODIFIER.has(word)) return 'modifier';
      if (TYPE.has(word)) return 'typeName';
      if (TEMPORAL.has(word)) return 'operatorKeyword';
      if (CONST.has(word)) return 'bool';
      // An event or predicate name is capitalised (Process, GiveConsent).
      if (/^[A-Z]/.test(word)) return 'className';
      return 'variableName';
    }
    stream.next();
    return null;
  },
  languageData: { commentTokens: { line: '#' } },
});

// Colours from playground.css (--code-*): the site's warm palette, used
// sparingly. No bold and no italics: weight and slant are for prose.
const style = HighlightStyle.define([
  { tag: [t.keyword, t.heading], color: 'var(--code-kw)' },
  { tag: [t.operator, t.operatorKeyword], color: 'var(--code-op)' },
  { tag: [t.string, t.docString], color: 'var(--code-str)' },
  { tag: t.comment, color: 'var(--code-com)' },
  { tag: [t.modifier, t.typeName, t.labelName], color: 'var(--code-str)' },
  { tag: t.className, color: 'var(--code-name)' },
  { tag: [t.number, t.bool], color: 'var(--code-num)' },
]);

const theme = EditorView.theme({
  '&': { height: '100%', color: 'var(--text)', backgroundColor: 'transparent', fontSize: '.82rem' },
  '.cm-scroller': { fontFamily: 'var(--mono)', lineHeight: '1.65', overscrollBehavior: 'none' },
  '.cm-content': { caretColor: 'var(--accent)', padding: '.6rem 0' },
  '&.cm-focused': { outline: 'none' },
  '.cm-cursor': { borderLeftColor: 'var(--accent)' },
  '.cm-gutters': { backgroundColor: 'transparent', color: 'var(--faint)', border: 'none', paddingLeft: '.25rem' },
  '.cm-lineNumbers .cm-gutterElement': { paddingRight: '.6rem' },
  '.cm-activeLine': { backgroundColor: 'transparent' },
  '.cm-activeLineGutter': { backgroundColor: 'transparent', color: 'var(--muted)' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection':
    { backgroundColor: 'color-mix(in srgb, var(--accent) 28%, transparent) !important' },
  '.cm-panels': { backgroundColor: 'transparent', color: 'var(--muted)', fontFamily: 'var(--mono)', fontSize: '.75rem' },
  '.cm-panels-bottom': { borderTop: '1px solid var(--line)' },
  '.cm-vim-panel input': { color: 'var(--text)', fontFamily: 'var(--mono)' },
  '.cm-fat-cursor': { background: 'color-mix(in srgb, var(--accent) 70%, transparent) !important', color: 'var(--bg) !important' },
  '&:not(.cm-focused) .cm-fat-cursor': { background: 'none !important', outline: '1px solid var(--accent)' },
  '.cm-matchingBracket': { backgroundColor: 'transparent', outline: '1px solid var(--faint)' },
  // Lex's errors and warnings (see setProblems).
  '.cm-lintRange-error': { backgroundImage: 'none', textDecoration: 'underline wavy var(--lint-error)', textUnderlineOffset: '3px', textDecorationSkipInk: 'none' },
  '.cm-lintRange-warning': { backgroundImage: 'none', textDecoration: 'underline wavy var(--lint-warning)', textUnderlineOffset: '3px', textDecorationSkipInk: 'none' },
  '.cm-gutter-lint': { width: '.9em' },
  '.cm-gutter-lint .cm-gutterElement': { padding: '0 0 0 .2em' },
  '.cm-lint-marker': { width: '.55em', height: '.55em', borderRadius: '50%', marginTop: '.5em', content: 'none' },
  '.cm-lint-marker-error': { backgroundColor: 'var(--lint-error)', content: 'none' },
  '.cm-lint-marker-warning': { backgroundColor: 'var(--lint-warning)', content: 'none' },
  '.cm-tooltip': { backgroundColor: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--line)', borderRadius: '6px', boxShadow: '0 4px 14px rgb(0 0 0 / .18)' },
  '.cm-tooltip-lint': { padding: '0', fontFamily: 'var(--sans, inherit)', fontSize: '.8rem', maxWidth: '34rem' },
  '.cm-diagnostic': { padding: '.35rem .6rem', borderLeftWidth: '3px' },
  '.cm-diagnostic-error': { borderLeftColor: 'var(--lint-error)' },
  '.cm-diagnostic-warning': { borderLeftColor: 'var(--lint-warning)' },
  '.cm-panel.cm-panel-lint': { display: 'none' },
  '.cm-lex-help': { padding: '.45rem .65rem', fontFamily: 'var(--sans, inherit)', fontSize: '.8rem', maxWidth: '30rem', lineHeight: '1.45' },
  '.cm-lex-sig': { fontFamily: 'var(--mono)', fontSize: '.75rem', marginBottom: '.2rem', color: 'var(--text)' },
  '.cm-lex-help > div + div': { color: 'var(--muted)' },
  '.cm-lex-more': { display: 'block', marginTop: '.35rem', padding: '0', border: 'none', background: 'none', color: 'var(--accent)', font: 'inherit', cursor: 'pointer' },
  '.cm-tooltip.cm-tooltip-autocomplete > ul': { fontFamily: 'var(--mono)', fontSize: '.8rem', maxHeight: '14em' },
  '.cm-tooltip.cm-tooltip-autocomplete > ul > li': { padding: '.15rem .6rem' },
  '.cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected]': { backgroundColor: 'color-mix(in srgb, var(--accent) 22%, transparent)', color: 'var(--text)' },
  '.cm-completionDetail': { color: 'var(--faint)', fontStyle: 'normal', marginLeft: '.8em', fontFamily: 'var(--sans, inherit)' },
  '.cm-completionMatchedText': { textDecoration: 'none', fontWeight: '600' },
  '.cm-tooltip.cm-completionInfo': { fontFamily: 'var(--sans, inherit)', fontSize: '.8rem', padding: '.4rem .6rem', maxWidth: '24rem' },
  '.cm-snippetField': { backgroundColor: 'color-mix(in srgb, var(--accent) 14%, transparent)' },
});

// ---- Vocabulary, completion, hover help -----------------------------------
// The names a program declares, read from its text: events and predicates
// (with their arguments and docstrings), types, rules.
export function vocabulary(text) {
  const events = new Map(), types = new Map(), rules = new Set();
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    let m = /^\s*((?:(?:causable|suppressable|observable|internal)\s+)*)(functional\s+)?(event|predicate)\s+([A-Za-z_][\w']*)/.exec(l);
    if (m) {
      const ev = { name: m[4], kind: (m[1] + (m[2] || '') + m[3]).replace(/\s+/g, ' ').trim(), args: [], doc: '' };
      let j = i + 1;
      if (j < lines.length && /^\s*"""/.test(lines[j])) {
        let d = lines[j].replace(/^\s*"""/, '');
        while (!d.includes('"""') && ++j < lines.length) d += ' ' + lines[j].trim();
        ev.doc = d.replace(/""".*$/, '').trim();
        j++;
      }
      for (; j < lines.length; j++) {
        const a = /^\s+([a-z_][\w']*)\s*:\s*([\w ]+?)\s*$/.exec(lines[j]);
        if (!a) break;
        ev.args.push([a[1], a[2]]);
      }
      if (!events.has(ev.name) || ev.args.length) events.set(ev.name, ev);
      continue;
    }
    m = /^\s*(refine\s+)?type\s+([A-Za-z_][\w']*)(?:\s+is\s+([\w ]+?))?\s*$/.exec(l);
    if (m) { if (!types.has(m[2]) || m[3]) types.set(m[2], m[3] || ''); continue; }
    m = /^\s*rule\s+"([^"]+)"/.exec(l);
    if (m) rules.add(m[1]);
  }
  return { events, types, rules };
}

// The rules a file declares, in order: 1-based line and name (if any). A
// "rule" line that only refers to a rule (under except, scope, by) is left out:
// a declaration is followed by its docstring, fix or whenever.
export function declaredRules(text) {
  const lines = text.split('\n'), out = [];
  for (let i = 0; i < lines.length; i++) {
    const m = /^\s*rule\b\s*(?:"([^"]*)")?/.exec(lines[i]);
    if (!m) continue;
    let j = i + 1;
    while (j < lines.length && !lines[j].trim()) j++;
    if (j < lines.length && /^\s*("""|fix\b|whenever\b)/.test(lines[j])) out.push({ line: i + 1, name: m[1] || null });
  }
  return out;
}

const signature = (ev) => `${ev.kind} ${ev.name}(${ev.args.map(([a, ty]) => `${a} : ${ty}`).join(', ')})`;

function completions(getText) {
  const keywords = Object.keys(WORDS).map((w) => ({ label: w, type: 'keyword', detail: WORDS[w].text.length > 60 ? '' : WORDS[w].text }));
  const snippets = SNIPPETS.map((x) => snippetCompletion(x.snippet, { label: x.label, detail: x.detail, type: 'text', boost: -1 }));
  return (ctx) => {
    const word = ctx.matchBefore(/[\w']+/);
    const line = ctx.state.doc.lineAt(ctx.pos);
    const before = line.text.slice(0, ctx.pos - line.from);
    // Not inside comments, strings or docstrings.
    if (/#/.test(before) || (before.split('"').length - 1) % 2) return null;
    if (!word && !ctx.explicit) return null;
    const from = word ? word.from : ctx.pos;
    const { events, types, rules } = vocabulary(getText());
    const options = [];
    for (const ev of events.values()) {
      const call = ev.args.length ? `${ev.name}(${ev.args.map(([a]) => '${' + a + '}').join(', ')})` : ev.name;
      options.push(snippetCompletion(call, { label: ev.name, type: 'function', detail: ev.kind, info: ev.doc || undefined, boost: 2 }));
    }
    for (const [ty, base] of types) options.push({ label: ty, type: 'type', detail: base ? `type, is ${base}` : 'type' });
    if (/rule\s+"?[^"]*$/.test(before) || /\b(except|scope|by)\s*$/.test(before)) for (const r of rules) options.push({ label: r, type: 'constant', detail: 'rule' });
    options.push(...keywords);
    if (/^\s*[\w']*$/.test(before)) options.push(...snippets);
    return { from, options, validFor: /^[\w']*$/ };
  };
}

function hoverHelp(getText, onHelp, onDoc, fileName) {
  return hoverTooltip((view, pos) => {
    const line = view.state.doc.lineAt(pos);
    const at = pos - line.from;
    let a = at, b = at;
    while (a > 0 && /[\w']/.test(line.text[a - 1])) a--;
    while (b < line.text.length && /[\w']/.test(line.text[b])) b++;
    if (a === b) return null;
    const word = line.text.slice(a, b);
    // Not in comments or docstrings.
    if (line.text.slice(0, a).includes('#') || /^\s*"""/.test(line.text)) return null;
    const ev = vocabulary(getText()).events.get(word);
    const help = WORDS[word];
    if (!ev && !help) return null;
    // A rule's own "rule" keyword, or an event: it can be shown in Lexdoc.
    let target = ev ? { kind: 'event', name: word } : null;
    if (word === 'rule') {
      const k = declaredRules(view.state.doc.toString()).findIndex((r) => r.line === line.number);
      if (k >= 0) target = { kind: 'rule', file: fileName(), index: k };
    }
    return {
      pos: line.from + a, end: line.from + b, above: true,
      create() {
        const dom = document.createElement('div');
        dom.className = 'cm-lex-help';
        const head = document.createElement('div');
        if (ev) {
          head.className = 'cm-lex-sig';
          head.textContent = signature(ev);
          dom.append(head);
          if (ev.doc) { const d = document.createElement('div'); d.textContent = ev.doc; dom.append(d); }
        } else {
          head.textContent = help.text;
          dom.append(head);
          const more = document.createElement('button');
          more.type = 'button';
          more.className = 'cm-lex-more';
          more.textContent = `Reference: ${SECTIONS.find((x) => x.id === help.section).title}`;
          more.onclick = () => onHelp(help.section);
          dom.append(more);
        }
        if (target) {
          const show = document.createElement('button');
          show.type = 'button';
          show.className = 'cm-lex-more';
          show.textContent = 'Show in Lexdoc';
          show.onclick = () => onDoc(target);
          dom.append(show);
        }
        return { dom };
      },
    };
  }, { hoverTime: 400 });
}

// Safari on iPad sends one keydown for a held key, with no repeats (WebKit
// does this for hardware keyboards), so holding j in vim's normal mode moves
// one line, or repeats some keys and not others. So there a held key is
// replayed into vim until it is let go. Insert mode is left to the browser.
// ?keyrepeat=1 turns it on anywhere, for testing.
const ARROWS = { ArrowUp: '<Up>', ArrowDown: '<Down>', ArrowLeft: '<Left>', ArrowRight: '<Right>' };
const appleTouch = /iPad|iPhone/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const replayKeys = appleTouch || /[?&]keyrepeat=1/.test(location.search);
// The pace of the iPad's own key repeat (as its key log showed): 0.4 s, then 10 a second.
const REPEAT_AFTER = 400, REPEAT_EVERY = 100;
// ?keylog=1 shows what the browser sends (keys, focus, vim's mode, the replay
// timer) in a box at the bottom, with a Copy button, to debug this on a device.
const keylog = /[?&]keylog=1/.test(location.search) ? (() => {
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:99;max-height:38vh;overflow:auto;background:var(--bg);border-top:1px solid var(--line);font:11px/1.35 var(--mono);padding:.4rem .6rem;white-space:pre';
  const copy = document.createElement('button');
  copy.textContent = 'Copy log'; copy.type = 'button';
  copy.style.cssText = 'position:sticky;top:0;float:right;font:inherit;padding:.2rem .6rem;border-radius:99px;border:1px solid var(--line);background:var(--bg);color:var(--text)';
  const text = document.createElement('div');
  box.append(copy, text);
  addEventListener('DOMContentLoaded', () => document.body.append(box));
  if (document.body) document.body.append(box);
  const lines = [], t0 = performance.now();
  copy.onclick = () => navigator.clipboard?.writeText(lines.join('\n'));
  const log = (msg) => {
    const ce = document.querySelector('.cm-content')?.getAttribute('contenteditable');
    const act = document.activeElement?.className?.toString().slice(0, 14) || document.activeElement?.tagName;
    lines.push(`${String(Math.round(performance.now() - t0)).padStart(6)} ${msg}  [ce=${ce} focus=${act}]`);
    if (lines.length > 400) lines.shift();
    text.textContent = lines.slice(-60).reverse().join('\n');
  };
  const ev = (e) => log(`${e.type} ${e.key ?? e.inputType ?? ''}${e.repeat ? ' REPEAT' : ''}${e.isComposing ? ' composing' : ''}${e.data ? ' data=' + e.data : ''}`);
  for (const t of ['keydown', 'keyup', 'keypress', 'beforeinput', 'input', 'compositionstart', 'compositionend', 'focusin', 'focusout']) addEventListener(t, ev, true);
  return log;
})() : () => {};

function heldKeys() {
  let timer = null, held = null, heldCtrl = false, fired = 0;
  const stop = (why = '') => { if (timer) keylog(`  replay stop ${why} after ${fired}`); clearTimeout(timer); clearInterval(timer); timer = null; held = null; };
  addEventListener('blur', () => stop('window blur'));
  document.addEventListener('visibilitychange', () => stop('hidden'));
  const outsideInsert = (view) => { const st = getCM(view)?.state.vim; return st && !st.insertMode; };
  return Prec.highest(EditorView.domEventHandlers({
    keydown(e, view) {
      if (!replayKeys) return false;
      // The browser's own repeats are dropped outside insert mode: iPad sends
      // them for some keys and not others, and not after insert mode, so every
      // held key repeats on the timer below instead, at one pace.
      if (e.repeat) {
        if (!outsideInsert(view)) return false;
        e.preventDefault();
        return true;
      }
      stop('keydown ' + e.key);
      // Ctrl commands (Ctrl-R, Ctrl-D, Ctrl-E...) repeat too; Cmd and Option are left alone.
      if (e.metaKey || e.altKey || e.isComposing) return false;
      const key = e.ctrlKey ? (e.key.length === 1 ? `<C-${e.key.toLowerCase()}>` : null) : e.key.length === 1 ? e.key : ARROWS[e.key];
      const cm = getCM(view);
      if (!key || !outsideInsert(view)) return false;
      keylog(`  replay armed ${key} mode=${cm.state.vim.mode}`);
      held = e.key; heldCtrl = e.ctrlKey; fired = 0;
      timer = setTimeout(() => {
        timer = setInterval(() => {
          if (!outsideInsert(view) || !view.hasFocus) return stop('(insert or blur)');
          fired++; Vim.handleKey(cm, key, 'user');
        }, REPEAT_EVERY);
      }, REPEAT_AFTER);
      return false;
    },
    // Only letting go of the held key stops it (a key pressed before is often
    // let go after the next one is down), and so does letting go of Ctrl in a
    // Ctrl command. Shift may change j into J.
    keyup: (e) => { if (held !== null && (e.key.toLowerCase() === held.toLowerCase() || (e.key === 'Control' && heldCtrl))) stop('keyup ' + e.key); return false; },
    blur: () => { stop('blur'); return false; },
  }));
}

// On iPad, holding a letter in an editable element opens the accent picker
// (hold k, get a popup), even when vim takes the key. So outside insert mode
// the editor is not editable there, only focusable, and it becomes editable
// again for insert and replace mode.
const editSlot = new Compartment();
// Keys that are down right now. A key held while the editor turns editable
// (f s a: s is still down when a starts insert mode) gets the accent picker
// too, so the switch waits until every key is up; what is typed meanwhile is
// put in by hand.
const down = new Set();
addEventListener('keydown', (e) => down.add(e.key.toLowerCase()), true);
// Safari may send no keyup for a letter let go while Cmd is down, so Cmd's keyup clears all.
addEventListener('keyup', (e) => { if (e.key === 'Meta') down.clear(); else down.delete(e.key.toLowerCase()); }, true);
addEventListener('blur', () => down.clear());
const notEditableOutsideInsert = () => [
  editSlot.of(EditorView.editable.of(false)),
  EditorView.contentAttributes.of({ tabindex: '0' }),
  ViewPlugin.define((view) => {
    let cm = null, insert = false;
    const set = (on) => { if (on !== view.state.facet(EditorView.editable)) view.dispatch({ effects: editSlot.reconfigure(EditorView.editable.of(on)) }); };
    const whenAllUp = () => { if (insert && down.size === 0) { keylog('  all keys up: editable'); set(true); } };
    const onKeyup = () => queueMicrotask(whenAllUp);
    addEventListener('keyup', onKeyup, true);
    addEventListener('blur', onKeyup);
    const onMode = (e) => queueMicrotask(() => {
      insert = e.mode === 'insert' || e.mode === 'replace';
      keylog(`  vim mode ${e.mode}${insert && down.size ? ' (waiting for ' + [...down].join(' ') + ' to be let go)' : ''}`);
      if (!insert) set(false); else { whenAllUp(); setTimeout(() => { down.clear(); whenAllUp(); }, 1500); } // in case a keyup never comes
    });
    queueMicrotask(() => { cm = getCM(view); cm?.on('vim-mode-change', onMode); });
    view.waitingInsert = () => insert && !view.state.facet(EditorView.editable);
    return { destroy: () => { cm?.off('vim-mode-change', onMode); removeEventListener('keyup', onKeyup, true); removeEventListener('blur', onKeyup); } };
  }),
  Prec.highest(EditorView.domEventHandlers({
    keydown(e, view) {
      if (!view.waitingInsert?.() || e.key.length !== 1 || e.ctrlKey || e.metaKey || e.altKey) return false;
      e.preventDefault();
      view.dispatch(view.state.replaceSelection(e.key), { userEvent: 'input.type', scrollIntoView: true });
      return true;
    },
  })),
];

// One EditorState per file, so each tab keeps its own undo history.
// Vim mode is optional (a checkbox on the page); :w runs Lex. onChange(name,
// text) is called on every edit. Problems (Lex's errors and warnings, with
// 1-based lines and 0-based columns) are kept per file and drawn as
// underlines, margin dots and hover messages.
export function createEditor(parent, onRun, { vimMode = false, onChange = () => {}, allText = () => '', onHelp = () => {}, onDoc = () => {} } = {}) {
  const vimSlot = new Compartment();
  const vimExt = () => (vimMode ? [vim({ status: true }), heldKeys(), replayKeys ? notEditableOutsideInsert() : []] : []);
  Vim.defineEx('write', 'w', () => onRun());
  let current = null;
  const extensions = [
    vimSlot.of(vimExt()),
    lineNumbers(), lintGutter(), highlightActiveLineGutter(), highlightActiveLine(), drawSelection(), history(),
    bracketMatching(), indentUnit.of('    '), lex, syntaxHighlighting(style), theme,
    // A linter source that finds nothing: diagnostics come from Lex's runs
    // (setDiagnostics), this only makes the lint extension keep them mapped.
    linter(null),
    autocompletion({ override: [completions(allText)], icons: false }),
    hoverHelp(allText, onHelp, onDoc, () => current),
    EditorView.updateListener.of((u) => { if (u.docChanged && current !== null) onChange(current, u.state.doc.toString()); }),
    keymap.of([{ key: 'Mod-Enter', run: () => { onRun(); return true; } },
      { key: 'Tab', run: acceptCompletion }, ...completionKeymap,
      indentWithTab, ...defaultKeymap, ...historyKeymap]),
  ];
  const states = new Map();
  const problems = new Map();
  const view = new EditorView({ parent, state: EditorState.create({ doc: '', extensions }) });
  const toDiagnostics = (doc, list) => (list || []).map((p) => {
    const line = (n) => doc.line(Math.min(Math.max(n, 1), doc.lines));
    const a = line(p.line), b = line(p.endLine ?? p.line);
    const from = Math.min(a.from + Math.max(p.col, 0), a.to);
    let to = Math.min(b.from + Math.max(p.endCol ?? p.col, 0) + 1, b.to);
    if (to <= from) to = Math.min(from + 1, doc.length);
    return { from, to, severity: p.severity || 'error', message: p.message };
  });
  const apply = () => view.dispatch(setDiagnostics(view.state, toDiagnostics(view.state.doc, problems.get(current))));
  return {
    view,
    get value() { return view.state.doc.toString(); },
    get name() { return current; },
    // Shows a file; text is used only the first time the file is shown.
    show(name, text) {
      if (current !== null) states.set(current, view.state);
      current = name;
      view.setState(states.get(name) || EditorState.create({ doc: text, extensions }));
      view.dispatch({ effects: vimSlot.reconfigure(vimExt()) });
      apply();
    },
    setVim(on) {
      vimMode = on;
      view.dispatch({ effects: vimSlot.reconfigure(vimExt()) });
      view.focus();
    },
    // Problems by file name; files not named lose theirs.
    setProblems(byFile) {
      problems.clear();
      for (const [f, list] of Object.entries(byFile)) problems.set(f, list);
      apply();
    },
    // Puts the cursor on a problem's place and brings it into view.
    reveal(p) {
      const [d] = toDiagnostics(view.state.doc, [p]);
      view.dispatch({ selection: { anchor: d.from, head: d.to }, effects: EditorView.scrollIntoView(d.from, { y: 'center' }) });
      view.focus();
    },
    rename(from, to) {
      if (states.has(from)) { states.set(to, states.get(from)); states.delete(from); }
      if (current === from) current = to;
    },
    forget(name) { states.delete(name); },
    reset() { states.clear(); current = null; },
    focus() { view.focus(); },
  };
}

// Lex source as HTML, for the reference's examples (same classes as the output).
export function highlightLex(text) {
  const re = /(#[^\n]*)|("""[\s\S]*?"""|"(?:[^"\\\n]|\\.)*"?)|([A-Za-z_][\w']*)|([\s\S])/g;
  let out = '', m;
  while ((m = re.exec(text))) {
    const [all, com, str, word] = m;
    let cls = com ? 'tok-com' : str ? 'tok-str' : '';
    if (word) cls = SECTION.has(word) || DECL.has(word) || MODIFIER.has(word) ? 'tok-kw'
      : TEMPORAL.has(word) ? 'tok-op' : TYPE.has(word) ? 'tok-com' : /^[A-Z]/.test(word) ? 'tok-fn' : '';
    out += cls ? `<span class="${cls}">${esc(all)}</span>` : esc(all);
  }
  return out;
}

// MFOTL output: "Signature:" lists, LET … IN formulas, predicates.
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
export function highlightMfotl(text) {
  const re = /("[^"\n]*")|\b(LET|IN|Signature|Formula)\b|\b(int|string|float|bool)\b|([A-Za-z_][\w']*)(?=\()|([¬∧∨→↔∃∀⧫◊■□●○⊤⊥]|\b[SU](?=\[))|(\[[^\])\n]*[\])])|([\s\S])/g;
  let out = '', m;
  while ((m = re.exec(text))) {
    const [all, str, kw, type, fn, op, interval] = m;
    const cls = str ? 'tok-str' : kw ? 'tok-kw' : type ? 'tok-com' : fn ? 'tok-fn' : op ? 'tok-op' : interval ? 'tok-com' : '';
    out += cls ? `<span class="${cls}">${esc(all)}</span>` : esc(all);
  }
  return out;
}

// ---- MFOTL layout -----------------------------------------------------------
// Lex prints a formula on one line. formatMfotl lays it out to fit `width`
// columns: a chain of LET … IN bindings one binding per line (or block),
// long conjunctions and disjunctions one operand per line with the operator
// first, quantifiers and temporal prefixes kept with what they bind.
// Whatever fits on a line is printed exactly as Lex printed it.
const TOKEN = /"(?:[^"\\]|\\.)*"|[∃∀][\w']+\.|(?:[∧∨→↔]|\b[SU](?=\[))(?:\[[^\]\)\n]*[\]\)])?(?::[LR])?|[□◊⧫●○■◆](?:\[[^\]\)\n]*[\]\)])?(?::[LR])?|[()]|,|>=|<=|<>|[=<>+\-*\/^]|[^\s()",=<>+\-*\/^∧∨→↔∃∀□◊⧫●○■◆]+|\S/gy;
const BINARY = /^(?:[∧∨→↔]|[SU]\[)/;
const PREFIX = /^(?:[∃∀][\w']+\.|[□◊⧫●○■◆]|¬|NOT)/;
function parseMfotl(text) {
  const root = { items: [] }, stack = [root];
  const ws = /\s*/y;
  let pos = 0;
  while (pos < text.length) {
    ws.lastIndex = pos; ws.exec(text);
    const sp = ws.lastIndex > pos;
    pos = ws.lastIndex;
    if (pos >= text.length) break;
    TOKEN.lastIndex = pos;
    const m = TOKEN.exec(text);
    const t = m[0];
    pos = TOKEN.lastIndex;
    const top = stack[stack.length - 1];
    if (t === '(') { const g = { sp, items: [] }; top.items.push(g); stack.push(g); }
    else if (t === ')' && stack.length > 1) stack.pop();
    else top.items.push({ sp, t });
  }
  return root.items;
}
const flat = (items) => items.map((x, i) => (i && x.sp ? ' ' : '') + (x.items ? `(${flat(x.items)})` : x.t)).join('');
const colAfter = (s, col) => (s.includes('\n') ? s.length - s.lastIndexOf('\n') - 1 : col + s.length);
export function formatMfotl(text, width = 80) {
  const pad = (n) => '\n' + ' '.repeat(n);
  // A sequence of items, starting at column col; continuation lines at ind.
  function seq(items, ind, col) {
    if (col + flat(items).length <= width) return flat(items);
    if (items[0] && items[0].t === 'LET') return lets(items, ind);
    // Split at the operators of this level.
    const parts = [[]], ops = [];
    for (const x of items) {
      if (x.t && BINARY.test(x.t) && parts[parts.length - 1].length) { ops.push(x.t); parts.push([]); }
      else parts[parts.length - 1].push(x);
    }
    if (parts.length === 1) return operand(items, ind, col);
    let out = operand(parts[0], ind, col);
    ops.forEach((op, i) => { out += pad(ind) + op + ' ' + operand(parts[i + 1], ind + op.length + 1, ind + op.length + 1); });
    return out;
  }
  // LET head = def IN rest, where rest may be another LET.
  function lets(items, ind) {
    const out = [];
    let rest = items;
    while (rest[0] && rest[0].t === 'LET') {
      const eq = rest.findIndex((x) => x.t === '=');
      let depth = 0, inAt = -1;
      for (let i = 0; i < rest.length; i++) {
        if (rest[i].t === 'LET') depth++;
        else if (rest[i].t === 'IN' && --depth === 0) { inAt = i; break; }
      }
      if (eq < 0 || inAt < 0) break;
      const head = rest.slice(0, eq + 1), def = rest.slice(eq + 1, inAt);
      const one = `${flat(head)} ${flat(def)} IN`;
      if (ind + one.length <= width) out.push(one);
      else {
        // A long head: one parameter per line.
        const h = ind + flat(head).length <= width ? flat(head)
          : 'LET ' + operand(head.slice(1, -1), ind + 4, ind + 4) + ' =';
        const tail = ` ${flat(def)} IN`;
        out.push(colAfter(h, ind) + tail.length <= width ? h + tail
          : h + pad(ind + 2) + seq(def, ind + 2, ind + 2) + pad(ind) + 'IN');
      }
      rest = rest.slice(inAt + 1);
    }
    if (rest.length) out.push(seq(rest, ind, ind));
    return out.join(pad(ind));
  }
  // One operand: prefixes (quantifiers, ¬, temporal operators), then a
  // parenthesised group or a call; anything else stays on its line.
  function operand(items, ind, col) {
    const s = flat(items);
    if (col + s.length <= width) return s;
    let k = 0;
    while (k < items.length - 1 && items[k].t && PREFIX.test(items[k].t)) k++;
    const pre = flat(items.slice(0, k)), rest = items.slice(k);
    const at = col + pre.length + (k && rest[0].sp ? 1 : 0);
    const lead = pre + (k && rest[0].sp ? ' ' : '');
    if (rest.length === 1 && rest[0].items) {
      const g = rest[0].items;
      // A long prefix (∃c. ∃d. ∃ds. …): the group goes on its own lines.
      if (k && at - ind > width / 3) return pre + pad(ind + 2) + '(' + seq(g, ind + 3, ind + 3) + ')';
      // ((a ∧ b) ∧ c) ∧ d, as Lex nests long conjunctions: keep the
      // operators at this indentation rather than one column further each.
      let depth = 0;
      for (let x = g; x[0] && x[0].items; x = x[0].items) depth++;
      if (depth >= 3) return lead + '(' + seq(g, ind, at + 1) + ')';
      // Deep in such a nest: continue two columns in, not under the bracket.
      if (at - ind > width / 3) return lead + '(' + seq(g, ind + 2, at + 1) + ')';
      return lead + '(' + seq(g, at + 1, at + 1) + ')';
    }
    if (rest.length >= 2 && rest[0].t && rest[1].items && rest.slice(2).every((x) => x.t && !x.sp)) {
      // A call: one argument per line.
      const name = rest[0].t, args = [[]];
      for (const x of rest[1].items) (x.t === ',' ? args.push([]) : args[args.length - 1].push(x));
      const c = at + name.length + 1;
      return lead + name + '(' + args.map((a) => flat(a)).join(',' + pad(c)) + ')' + flat(rest.slice(2));
    }
    if (k && rest.length > 1) return lead + seq(rest, at, at);
    return s;
  }
  return seq(parseMfotl(text), 0, 0);
}
