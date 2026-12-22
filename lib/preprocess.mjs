// Turns the thesis LaTeX into LaTeX that pandoc converts well, replacing the
// constructs pandoc cannot handle (proof trees, TikZ, algorithms, listings)
// with markers that lib/postprocess.mjs turns into HTML.
import fs from 'node:fs';
import path from 'node:path';

// Reads a balanced {...} group starting at s[i] === '{'. Returns [content, indexAfter].
export function readGroup(s, i) {
  let depth = 0;
  for (let j = i; j < s.length; j++) {
    const c = s[j];
    if (c === '\\') { j++; continue; }
    if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return [s.slice(i + 1, j), j + 1];
  }
  throw new Error('Unbalanced braces near: ' + s.slice(i, i + 60));
}

const skipSpace = (s, i) => { while (i < s.length && /\s/.test(s[i])) i++; return i; };

// Replaces every \name{arg} with fn(arg), honouring nested braces.
function replaceCommand(s, name, fn) {
  const re = new RegExp('\\\\' + name + '\\s*(?=\\{)', 'g');
  let out = '';
  let last = 0;
  let m;
  while ((m = re.exec(s))) {
    const [arg, end] = readGroup(s, m.index + m[0].length);
    out += s.slice(last, m.index) + fn(arg);
    last = end;
    re.lastIndex = end;
  }
  return out + s.slice(last);
}

// Inlines \input files; an \input on a commented-out line stays out.
// Macro files (opts.macroFiles) are left out: KaTeX gets their definitions instead.
function inlineInputs(tex, dir, skip = []) {
  return tex.replace(/^([^%\n]*?)\\input\{([^}]+)\}/gm, (_, before, f) => {
    const name = f.endsWith('.tex') ? f : f + '.tex';
    if (skip.includes(name)) return before;
    const file = path.join(dir, name);
    return before + inlineInputs(fs.readFileSync(file, 'utf8'), dir, skip);
  });
}

const stripComments = (tex) => tex
  .split('\n')
  .filter((l) => !/^\s*%/.test(l))
  .map((l) => l.replace(/(^|[^\\])%.*$/, '$1'))
  .join('\n');

// \prfStackPremises takes any number of premises, which a KaTeX macro cannot:
// turn it into a one-column array with one premise per row.
function convertStackedPremises(s) {
  const re = /\\prfStackPremises\s*(?=\{)/g;
  let out = '';
  let last = 0;
  let m;
  while ((m = re.exec(s))) {
    const rows = [];
    let j = m.index + m[0].length;
    for (;;) {
      const k = skipSpace(s, j);
      if (s[k] !== '{') break;
      const [g, end] = readGroup(s, k);
      rows.push(convertStackedPremises(g).trim());
      j = end;
    }
    out += s.slice(last, m.index) + `\\begin{array}{c}${rows.join(' \\\\ ')}\\end{array}`;
    last = j;
    re.lastIndex = j;
  }
  return out + s.slice(last);
}

// \prftree[r]{label}{premise}...{conclusion} -> \prfrule{label}{premises}{conclusion}
function convertProofTrees(s) {
  let out = '';
  let i = 0;
  for (;;) {
    const at = s.indexOf('\\prftree', i);
    if (at === -1) return out + s.slice(i);
    out += s.slice(i, at);
    let j = at + '\\prftree'.length;
    let labelled = false;
    for (j = skipSpace(s, j); s[j] === '['; j = skipSpace(s, j)) {
      const close = s.indexOf(']', j);
      if (/[rl]/.test(s.slice(j + 1, close))) labelled = true;
      j = close + 1;
    }
    const groups = [];
    for (;;) {
      const k = skipSpace(s, j);
      if (s[k] !== '{') break;
      const [g, end] = readGroup(s, k);
      groups.push(convertProofTrees(g).trim());
      j = end;
    }
    const label = labelled ? groups.shift() : '';
    const conclusion = groups.pop() ?? '';
    const premises = groups.filter(Boolean).join(' \\quad ');
    out += `\\prfrule{${label}}{${premises}}{${conclusion}}`;
    i = j;
  }
}

// algorithmic environments become plain numbered lines (an enumerate inside
// an "algolines" block), with \For bodies indented.
function convertAlgorithmic(s, state) {
  return s.replace(/\\begin\{algorithmic\}(?:\[[^\]]*\])?([\s\S]*?)\\end\{algorithmic\}/g, (_, inner) => {
    let body = replaceCommand(inner, 'Function', (name) => `\\State \\textbf{let} ${name} `)
      .replace(/(\\State \\textbf\{let\} [^\n]*?)\{([^{}\n]*)\}\s*\n/, '$1$2 =\n');
    body = replaceCommand(body, 'For', (cond) => `\\State⟪+⟫ \\textbf{for} ${cond} \\textbf{do}`)
      .replace(/\\EndFor/g, '\\State⟪-⟫ \\textbf{end for}')
      .replace(/\\EndFunction/g, '')
      .replace(/\\Return/g, '\\textbf{return}')
      .replace(/\\hspace\{[^}]*\}/g, '');
    let depth = 0;
    const lines = body.split('\\State').slice(1).map((line, k) => {
      line = line.replace(/\\label\{([^}]+)\}/g, (_m, l) => { state.labels[l] = String(k + 1); return ''; }).trim();
      if (line.startsWith('⟪-⟫')) depth -= 1;
      const indent = '~~~~'.repeat(Math.max(0, depth));
      if (line.startsWith('⟪+⟫')) depth += 1;
      // Spacing commands outside math would be dropped by pandoc: use non-breaking spaces.
      const text = line.replace(/^⟪[+-]⟫\s*/, '').split(/(\$[^$]*\$)/).map((part) => (part.startsWith('$') ? part : part
        .replace(/\\qquad/g, '~~~~~~').replace(/\\quad/g, '~~~').replace(/\\[;,]/g, '~'))).join('');
      return `\\item ${indent}${text}`;
    });
    return `\\begin{algolines}\n\\begin{enumerate}\n${lines.join('\n')}\n\\end{enumerate}\n\\end{algolines}`;
  });
}

function convertAlgorithms(s, state) {
  return s.replace(/\\begin\{algorithm\}(?:\[[^\]]*\])?([\s\S]*?)\\end\{algorithm\}/g, (_, body) => {
    state.algorithms += 1;
    const n = state.algorithms;
    let caption = '';
    body = replaceCommand(body, 'caption', (c) => { caption = c; return ''; });
    caption = caption.replace(/\\label\{([^}]+)\}/g, (_m, l) => { state.labels[l] = String(n); return `⟦label:${l}⟧`; });
    return `\\begin{algorithmblock}\n\\begin{algcaption}⟦algnum:${n}⟧${caption}\\end{algcaption}\n${body}\n\\end{algorithmblock}`;
  });
}

// Spacing commands in table cells, outside math, would be dropped by pandoc.
function keepTableSpacing(s) {
  s = s.replace(/\\begin\{tabular\}\{([^{}]*(?:\{[^{}]*\}[^{}]*)*)\}([\s\S]*?)\\end\{tabular\}/g, (whole, spec, body) => {
    // Rules between body rows separate groups of rows; pandoc drops them, so
    // they become marker rows that postprocess turns into borders. The top and
    // bottom rules, and a rule right after a single header row (which pandoc
    // reads as the end of the table head), stay as they are.
    const rule = /\\(?:toprule|midrule|bottomrule|hline)/g;
    let seenHeadRule = false;
    body = body.replace(rule, (m, at) => {
      const before = (body.slice(0, at).match(/\\\\/g) || []).length;
      const after = (body.slice(at).match(/\\\\/g) || []).length;
      if (before === 0 || after === 0) return m;
      if (!seenHeadRule && before === 1) { seenHeadRule = true; return m; }
      seenHeadRule = true;
      return '⟦rule⟧ \\\\';
    });
    // The column spec (for vertical rules) travels in the first cell.
    body = body.replace(/^(\s*(?:\\(?:toprule|hline)\s*)*)/, `$1⟦cols:${spec.replace(/\|/g, 'I').replace(/\s/g, '')}⟧`);
    return `\\begin{tabular}{${spec}}${body}\\end{tabular}`;
  });
  return s.replace(/\\begin\{tabular\}[\s\S]*?\\end\{tabular\}/g, (table) => table.split(/(\$[^$]*\$)/).map((part) =>
    (part.startsWith('$') ? part : part.replace(/\\qquad/g, '~~~~~~').replace(/\\quad/g, '~~~'))).join(''));
}

// \renewcommand{\labelenumi}{(\roman{enumi})} numbers the outer lists after it
// (i), (ii), ... until the enclosing environment ends. pandoc ignores that, so
// such lists get the label as an option, which pandoc reads.
function keepRomanLists(s) {
  const scopes = [false];
  let depth = 0;
  return s.replace(/\\renewcommand\*?\{?\\labelenumi\}?\{(\(?\\(\w+)\{enumi\}[^}\n]*)\}|\\(begin|end)\{([^}]+)\}(?!\[)/g, (m, _label, style, edge, env, at) => {
    if (style) { scopes[scopes.length - 1] = style === 'roman'; return ''; }
    if (edge === 'begin') {
      // A list with its own labels (\item[RQ1]) has no numbers to change.
      const own = /^\s*\\item\[/.test(s.slice(at + m.length));
      const mark = env === 'enumerate' && depth === 0 && scopes.at(-1) && !own;
      if (env === 'enumerate') depth += 1;
      scopes.push(scopes.at(-1));
      return mark ? `${m}[(i)]` : m;
    }
    if (env === 'enumerate') depth -= 1;
    if (scopes.length > 1) scopes.pop();
    return m;
  });
}

// Numbered align environments: number each row (chapter.n) ourselves, since
// pandoc drops equation numbers.
function numberEquations(s, state) {
  let chapter = 0;
  let eq = 0;
  return s.replace(/\\chapter\*?\{|\\begin\{align\}([\s\S]*?)\\end\{align\}/g, (m, body) => {
    if (body === undefined) {
      if (!m.includes('*')) { chapter += 1; eq = 0; }
      return m;
    }
    const rows = body.split(/\\\\/).filter((r) => r.trim());
    const out = rows.map((row) => {
      eq += 1;
      const num = `${chapter}.${eq}`;
      row = row.replace(/\\label\{([^}]+)\}/g, (_m, l) => { state.labels[l] = num; return `\\htmlId{${l}}{}`; });
      return `${row.trimEnd()} \\tag{${num}}`;
    });
    return `\\begin{equation*}\\begin{NUMBEREDALIGN}${out.join(' \\\\\n')}\\end{NUMBEREDALIGN}\\end{equation*}`;
  });
}

// opts (from the entry's entry.json): main (the root .tex file), textMacros
// (extra \\newcommand lines for pandoc), documentClass.
// Theorem-like environments as the thesis declares them (they decide the numbering).
const DEFAULT_THEOREMS = [
  '\\newtheorem{theorem}{Theorem}[chapter]',
  '\\newtheorem{example}[theorem]{Example}',
  '\\newtheorem{remark}[theorem]{Remark}',
  '\\newtheorem{corollary}[theorem]{Corollary}',
  '\\newtheorem{definition}[theorem]{Definition}',
  '\\newtheorem{lemma}[theorem]{Lemma}',
  '\\newtheorem{proposition}[theorem]{Proposition}',
];

export function preprocess(thesisDir, opts = {}) {
  const opts_ = opts;
  const main = fs.readFileSync(path.join(thesisDir, opts.main || 'thesis.tex'), 'utf8');
  const meta = {};
  for (const key of ['title', 'author', 'thesistype', 'supervisor', 'advisors', 'department', 'date']) {
    const m = stripComments(main).match(new RegExp('\\\\' + key + '\\{([^}]*)\\}'));
    if (m) meta[key] = m[1].trim();
  }

  const state = { labels: {}, algorithms: 0, listings: [], tikz: 0 };
  let body = main.slice(main.indexOf('\\begin{document}') + '\\begin{document}'.length, main.indexOf('\\end{document}'));
  body = inlineInputs(body, thesisDir, opts.macroFiles || []);

  // Listings are verbatim: lift them out before touching comments or macros.
  body = body.replace(/\\begin\{lstlisting\}(?:\[([^\]]*)\])?\n?([\s\S]*?)\\end\{lstlisting\}/g, (_, opts = '', code) => {
    // A global \lstset{mathescape} in the thesis's preamble: opts.listingMathescape.
    if (opts_.listingMathescape && !opts.includes('mathescape')) opts += (opts ? ',' : '') + 'mathescape';
    state.listings.push({ opts, code: code.replace(/\s+$/, '') });
    return `\n\n⟦lst:${state.listings.length - 1}⟧\n\n`;
  });

  body = stripComments(body);

  // Front and back matter that has no place on the web page.
  body = body
    .replace(/\\begin\{(titlingpage|titlepage)\}[\s\S]*?\\end\{\1\}/, '')
    .replace(/\\(frontmatter|mainmatter|backmatter|cleartorecto|tableofcontents)\b/g, '')
    .replace(/\\bibliographystyle\{[^}]*\}|\\bibliography\{[^}]*\}|\\includepdf(\[[^\]]*\])?\{[^}]*\}|\\printbibliography(\[[^\]]*\])?|\\addbibresource\{[^}]*\}/g, '')
    .replace(/\\begin\{abstract\}/, '\\chapter*{Abstract}')
    .replace(/\\begin\{center\}\s*\\textbf\{Abstract\}\s*\\end\{center\}/, '\\chapter*{Abstract}')
    .replace(/\\end\{abstract\}/, '');

  // Mark appendix chapters so they can be lettered.
  const app = body.indexOf('\\appendix');
  if (app !== -1) {
    body = body.slice(0, app) + body.slice(app + '\\appendix'.length).replace(/\\chapter\{/g, '\\chapter{⟦appendix⟧');
  }

  body = body.replace(/\\begin\{tikzpicture\}[\s\S]*?\\end\{tikzpicture\}/g, () => `\n\n⟦tikz:${state.tikz++}⟧\n\n`);
  // Table labels are dropped by pandoc; remember them in order.
  state.tableLabels = [...body.matchAll(/\\begin\{table\}[\s\S]*?\\end\{table\}/g)].map((m) => (m[0].match(/\\label\{([^}]+)\}/) || [])[1] || '');
  body = convertAlgorithmic(body, state);
  body = convertAlgorithms(body, state);
  body = keepTableSpacing(body);
  body = keepRomanLists(body);
  body = numberEquations(body, state);
  body = convertProofTrees(convertStackedPremises(body));

  // Syntax-colouring macros become markers that survive both text and math.
  const tok = (cls, wrap = (x) => x) => (arg) => `\\texttt{⟦${cls}:${wrap(arg)}⟧}`;
  body = replaceCommand(body, 'kw', tok('kw'));
  body = replaceCommand(body, 'bluekw', tok('id'));
  body = replaceCommand(body, 'graykw', tok('op'));
  body = replaceCommand(body, 'stringkw', tok('str', (x) => `"${x}"`));
  body = replaceCommand(body, 'triplestringkw', tok('str', (x) => `"""${x}"""`));

  // Table helpers pandoc does not know, and PDF icons that also exist as SVG.
  body = replaceCommand(body, 'makecell', (c) => c.replace(/\\\\/g, '\\newline '));
  body = body
    .replace(/\\multirow\{[^}]*\}\{[^}]*\}\s*(?=\{)/g, '')
    .replace(/\\Sequence\[([^\]]*)\]\{([^}]*)\}/g, '\\left\\langle{$2}\\right\\rangle_{$1}')
    .replace(/(\\includegraphics(?:\[[^\]]*\])?\{[^}]*)\.pdf\}/g, '$1.svg}');

  // An empty \cite{} prints nothing in the PDF either.
  body = body.replace(/\s*\\cite\{\s*\}/g, '');
  // Custom labels in numbered lists (\item[RQ1]) stay as a bold lead-in.
  body = body.replace(/\\begin\{enumerate\}[\s\S]*?\\end\{enumerate\}/g, (env) => env.replace(/\\item\[([^\]]+)\]/g, '\\item \\textbf{$1}~'));
  // A first row starting with "[" (a rule's name) is content; pandoc would drop it as an option.
  body = body.replace(/(\\begin\{(?:align|gather)\*?\}\s*)(?=\[)/g, '$1{}');
  // alignat* becomes a displayed alignedat, which KaTeX renders.
  body = body.replace(/\\begin\{alignat\*\}(\{\d+\})([\s\S]*?)\\end\{alignat\*\}/g,
    (_, n, rows) => `\\begin{equation*}\\begin{alignedat}${n}${rows}\\end{alignedat}\\end{equation*}`);

  // Keep citation locators: \cite[Figure 2]{key} -> \cite{key}⟦loc:Figure 2⟧
  body = body.replace(/\\cite\[([^\]]*)\]\{([^}]*)\}/g, '\\cite{$2}⟦loc:$1⟧');

  body = body
    .replace(/\\begin\{figure\*\}/g, '\\begin{figure}').replace(/\\end\{figure\*\}/g, '\\end{figure}')
    .replace(/\\begin\{figure\}\[[^\]]*\]/g, '\\begin{figure}')
    .replace(/\\(begin\{minipage\}(\[[^\]]*\])?\{[^}]*\}|end\{minipage\})/g, '')
    .replace(/\\(vspace|hspace)\*?\{[^}]*\}/g, '')
    .replace(/\\(centering|hfill|noindent|newpage|clearpage)\b/g, '');

  // Only the text-mode macros go to pandoc; math macros are handed to KaTeX.
  const preamble = String.raw`\documentclass{${opts.documentClass || 'book'}}
` + (opts.theorems || DEFAULT_THEOREMS).join('\n') + '\n' + (opts.textMacros || []).join('\n') + '\n\\begin{document}\n';
  return { tex: preamble + body + '\n\\end{document}\n', meta, state };
}

// Collects \newcommand definitions from the thesis's macro files as a KaTeX macro table.
export function katexMacros(thesisDir, files = ['macrosetup.tex', 'symbols.tex'], extra = {}) {
  const macros = {};
  for (const file of files) {
    const tex = stripComments(fs.readFileSync(path.join(thesisDir, file), 'utf8'));
    const re = /\\(?:re)?newcommand\*?\{(\\[A-Za-z]+)\}(?:\[(\d)\])?(?:\[[^\]]*\])?\s*(?=\{)/g;
    let m;
    while ((m = re.exec(tex))) {
      const [def] = readGroup(tex, m.index + m[0].length);
      macros[m[1]] = def;
    }
  }
  // Text-mode or colouring macros handled elsewhere.
  for (const k of ['\\Lex', '\\kw', '\\bluekw', '\\graykw', '\\stringkw', '\\triplestringkw']) delete macros[k];
  Object.assign(macros, {
    '\\phi': '\\varphi',
    '\\epsilon': '\\varepsilon',
    '\\ensuremath': '#1',
    '\\CIRCLE': '\\raisebox{-0.12em}{\\Large$\\bullet$}',
    '\\Circle': '\\raisebox{-0.12em}{\\Large$\\circ$}',
    '\\abs': '\\left\\lvert #1 \\right\\rvert',
    '\\norm': '\\left\\lVert #1 \\right\\rVert',
    '\\textsc': '\\text{#1}',
    '\\prfrule': '\\dfrac{\\;#2\\;}{\\;#3\\;}\\,{\\scriptsize\\textsf{#1}}',
  }, extra);
  return macros;
}
