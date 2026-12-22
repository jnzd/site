// The source editor (CodeMirror 6) with Lex syntax highlighting, and a small
// highlighter for the MFOTL output. Bundled into editor.js by assemble.mjs.
// Keywords follow Lex's lexer (src/lexer.mll) and the VS Code grammar
// (vscode/lex/syntaxes/lex.tmGrammar.json). Colours come from the site theme's
// --tok-* variables, so the playground matches the code on the thesis pages.
import { EditorState, Compartment } from '@codemirror/state';
import { vim, Vim } from '@replit/codemirror-vim';
import { EditorView, keymap, lineNumbers, highlightActiveLine, highlightActiveLineGutter, drawSelection } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { linter, lintGutter, setDiagnostics } from '@codemirror/lint';
import { StreamLanguage, HighlightStyle, syntaxHighlighting, indentUnit, bracketMatching } from '@codemirror/language';
import { tags as t } from '@lezer/highlight';

const words = (s) => new Set(s.split(/\s+/));
// Structure of a law: law "GDPR", article 6, paragraph 1, point a.
const SECTION = words('law title chapter section article paragraph point subpoint note');
// Statements and their modifiers.
const DECL = words('type is event predicate function functional variable rule replace whenever fix oblige permit '
  + 'constitute except scope import refine strengthen weaken assume by fulfilled lex rex formex akomaNtoso '
  + 'conditions effects exceptions scopes within before strictly after between excluded delaying if in the future past '
  + 'eventually always once suppressing causing and or not');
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

const style = HighlightStyle.define([
  { tag: [t.keyword, t.heading], color: 'var(--tok-kw)', fontWeight: '600' },
  { tag: [t.operator, t.operatorKeyword], color: 'var(--tok-op)' },
  { tag: [t.string, t.docString], color: 'var(--tok-str)' },
  { tag: t.docString, fontStyle: 'italic' },
  { tag: t.comment, color: 'var(--tok-com)', fontStyle: 'italic' },
  { tag: [t.modifier, t.typeName, t.labelName], color: 'var(--tok-com)' },
  { tag: t.className, color: 'var(--tok-fn)' },
  { tag: [t.number, t.bool], color: 'var(--accent)' },
]);

const theme = EditorView.theme({
  '&': { height: '100%', color: 'var(--text)', backgroundColor: 'transparent', fontSize: '.82rem' },
  '.cm-scroller': { fontFamily: 'var(--mono)', lineHeight: '1.5', overscrollBehavior: 'none' },
  '.cm-content': { caretColor: 'var(--accent)', padding: '.6rem 0' },
  '&.cm-focused': { outline: 'none' },
  '.cm-cursor': { borderLeftColor: 'var(--accent)' },
  '.cm-gutters': { backgroundColor: 'var(--panel)', color: 'var(--faint)', border: 'none', borderRight: '1px solid var(--line)', paddingLeft: '.25rem' },
  '.cm-lineNumbers .cm-gutterElement': { paddingRight: '.6rem' },
  '.cm-activeLine': { backgroundColor: 'color-mix(in srgb, var(--text) 4%, transparent)' },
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
});

// One EditorState per file, so each tab keeps its own undo history.
// Vim mode is optional (a checkbox on the page); :w runs Lex. onChange(name,
// text) is called on every edit. Problems (Lex's errors and warnings, with
// 1-based lines and 0-based columns) are kept per file and drawn as
// underlines, margin dots and hover messages.
export function createEditor(parent, onRun, { vimMode = false, onChange = () => {} } = {}) {
  const vimSlot = new Compartment();
  const vimExt = () => (vimMode ? vim({ status: true }) : []);
  Vim.defineEx('write', 'w', () => onRun());
  let current = null;
  const extensions = [
    vimSlot.of(vimExt()),
    lineNumbers(), lintGutter(), highlightActiveLineGutter(), highlightActiveLine(), drawSelection(), history(),
    bracketMatching(), indentUnit.of('    '), lex, syntaxHighlighting(style), theme,
    // A linter source that finds nothing: diagnostics come from Lex's runs
    // (setDiagnostics), this only makes the lint extension keep them mapped.
    linter(null),
    EditorView.updateListener.of((u) => { if (u.docChanged && current !== null) onChange(current, u.state.doc.toString()); }),
    keymap.of([{ key: 'Mod-Enter', run: () => { onRun(); return true; } },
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
