// The Lex quick reference: the sections of the Reference panel, and one-line
// explanations of keywords for hover help in the editor. Condensed from the
// Lex documentation (docs/reference in the Lex repository), which DOCS links.

export const DOCS = 'https://github.com/francois-hublet/lex/tree/artifact/docs/reference';

// Each section: id, title, html (a few sentences), code (an example), and
// doc (the page of the full documentation).
export const SECTIONS = [
  {
    id: 'structure', title: 'Structure of a law', doc: 'sections.md',
    html: `A program follows the structure of the legal text. <code>law</code> and <code>article</code> are required
      before any rule; <code>title</code>, <code>chapter</code>, <code>section</code>, <code>paragraph</code>,
      <code>point</code> and <code>subpoint</code> are optional levels in between and below.`,
    code: `law "Toy data protection law"

article "6" "Lawfulness of processing"
paragraph "1"
point "a"`,
  },
  {
    id: 'types', title: 'Types', doc: 'declarations.md#types',
    html: `A type is a sort of thing the law talks about. <code>is</code> gives the base type it is written as:
      <code>bool</code>, <code>int</code>, <code>float</code>, <code>string</code>, <code>time</code>,
      <code>span</code> or <code>money</code>. A type followed by keys is an enum type.`,
    code: `type data_subject
    """an identified or identifiable natural person"""

type purpose is string

type plan is string
    basic : "Basic"
    pro : "Pro"`,
  },
  {
    id: 'events', title: 'Events and predicates', doc: 'declarations.md#events-and-predicates',
    html: `An <code>event</code> happens at a point in time; a <code>predicate</code> holds or not. In the docstring,
      <code>{arg}</code> names an argument. The capability says what an enforcer can do:
      <code>observable</code> (see it), <code>suppressable</code> (see and prevent it), <code>causable</code>
      (make it happen), or <code>internal</code> (a legal concept, defined by rules).`,
    code: `suppressable event Process
    """Data {d} of user {u} is processed"""
    d : data
    u : user

internal predicate IsLawful
    """the processing of {d} is lawful"""
    d : data`,
  },
  {
    id: 'rules', title: 'Rules', doc: 'rules.md',
    html: `Every rule reads <em>whenever</em> some conditions hold, <em>then</em> something follows. The lines of a
      block are joined by <em>and</em>; free variables apply to all their values. The verb says what follows:
      <code>oblige</code> (shall hold), <code>constitute</code> (counts as holding),
      <code>except</code> (the referenced rules do not apply), <code>replace … constitute</code>,
      <code>scope</code> (the referenced rules only apply here).`,
    code: `rule "lawfulness"
    whenever
        Process(d, u)
    oblige
        HasConsented(u)`,
  },
  {
    id: 'obligations', title: 'Obligations and enforcement', doc: 'rules.md#enforceability',
    html: `An obligation is compiled into the policy only if it says how it is enforced:
      <code>enforceable suppressing</code> or <code>enforceable causing</code> a target, optionally
      <code>transparently</code> (the enforcer only acts when the rule would be broken).
      Targets: <code>condition[i]</code> (the i-th condition, from 0), <code>conditions</code>,
      <code>effects</code>, or an event name. <code>assume fulfilled</code> marks an obligation the system
      meets on its own.`,
    code: `rule
    whenever
        Process(d, u)
    oblige
        HasConsented(u)
    transparently enforceable suppressing condition[0]`,
  },
  {
    id: 'constitutive', title: 'Constitutive rules', doc: 'rules.md#constitutive-rules',
    html: `A constitutive rule defines a legal concept: its conclusions must be <code>internal</code> events or
      predicates. An internal predicate holds exactly when one of the rules that constitute it applies.`,
    code: `rule
    whenever
        ONCE GiveConsent(u)
    constitute
        HasConsented(u)`,
  },
  {
    id: 'exceptions', title: 'Exceptions, replacements, scopes', doc: 'rules.md#exceptions',
    html: `These rules refer to other rules, by name or by section. An exception switches the referenced rules off
      when its conditions hold; a replacement does that and states its own conclusions instead; a scope
      restricts them to where its conditions hold. They share variables with the rules they target, by name.`,
    code: `rule
    whenever
        LegalWarrant(d)
    except
        article "5" paragraph "1"

rule
    whenever
        IsMinor(u)
    replace
        rule "lawfulness"
    constitute
        HasParentalConsent(u)`,
  },
  {
    id: 'formulas', title: 'Formulas', doc: 'formulas.md',
    html: `Conditions and conclusions are formulas. <code>NOT</code>, <code>AND</code>, <code>OR</code>,
      <code>IMPLIES</code>, <code>IFF</code>, <code>EXISTS x.</code> and <code>FORALL x.</code> work as in
      logic; comparisons are <code>=</code>, <code>&lt;&gt;</code>, <code>&lt;</code>, <code>&lt;=</code>,
      <code>&gt;</code>, <code>&gt;=</code>; terms can use <code>+ - * / **</code> and <code>^</code> (strings).`,
    code: `EXISTS p. HasPurpose(a, p) AND NOT Objects(ds, p)
amount > USD 250000`,
  },
  {
    id: 'temporal', title: 'Time', doc: 'formulas.md#temporal-operators',
    html: `Past: <code>ONCE</code> (at some time), <code>HISTORICALLY</code> (at all times), <code>PREVIOUS</code>,
      <code>φ SINCE ψ</code>. Future: <code>EVENTUALLY</code>, <code>ALWAYS</code>, <code>NEXT</code>,
      <code>φ UNTIL ψ</code>. An interval bounds how far: <code>[0, 30d]</code>, <code>[1d, *)</code>, with
      units <code>s m h d M y</code>.`,
    code: `ONCE[0, 5y] GiveConsent(u)
(NOT Withdraw(u)) SINCE GiveConsent(u)
EVENTUALLY[0, 30d] Delete(d)`,
  },
  {
    id: 'patterns', title: 'Patterns in words', doc: 'formulas.md#patterns',
    html: `After <code>whenever</code> or <code>oblige</code>, a pattern applies to all lines of the block:
      <code>once</code>, <code>eventually</code>, <code>always in the past</code>,
      <code>always in the future</code>, with <code>within 30d</code>, <code>between 1d and 30d</code>,
      <code>before 1y</code> or <code>after 1y</code>.`,
    code: `rule
    whenever
        RequestErasure(u, d)
    oblige eventually within 30d
        Delete(d)
    enforceable causing effects`,
  },
  {
    id: 'values', title: 'Values', doc: 'formulas.md#terms',
    html: `Integers <code>42</code>, floats <code>3.5</code>, strings <code>"Alice"</code>, booleans
      <code>true</code>/<code>false</code>, spans <code>30s 5m 2h 1d 1M 5y</code>, money
      <code>CHF 2.50</code>, times in back quotes, and enum keys as bare names.`,
    code: '`2026-07-01 00:00:00`',
  },
  {
    id: 'aggregations', title: 'Aggregations', doc: 'formulas.md#aggregations',
    html: `<code>x &lt;- OP (y; groups; φ)</code> computes, like SQL, the <code>CNT</code>, <code>SUM</code>,
      <code>AVG</code>, <code>MED</code>, <code>MIN</code> or <code>MAX</code> of the values of
      <code>y</code> for which φ holds, per value of the grouping variables.`,
    code: `total <- SUM (amount; i; ONCE[0, 1y) Excluded(i, amount))`,
  },
  {
    id: 'refinements', title: 'Refinements (.rex)', doc: 'refinements.md',
    html: `A <code>.rex</code> file connects a law to a system. It starts with <code>refine name</code> (the
      <code>.lex</code> file), declares the system's events, and defines the law's events with
      <code>refine</code> rules. <code>refine type … is …</code> gives abstract types a base type;
      <code>assume true</code>/<code>false</code> fixes what the system does not observe. Lex checks with Z3
      that the system still meets the law.`,
    code: `refine privacy

refine type user is string

rule "r_Process"
    whenever
        StoreEmail(u, e)
    refine
        Process(e, u)`,
  },
  {
    id: 'replacing', title: 'Replacing rules in a refinement', doc: 'refinements.md#replacing-rules',
    html: `A refinement can swap rules of the law for its own: <code>strengthen</code> (the new rules imply the
      old ones, for obligations) or <code>weaken</code> (the converse). Z3 checks the implication.`,
    code: `replace
    strengthen
        article "13" paragraph "3"
    by
        rule "no_new_purpose"`,
  },
  {
    id: 'comments', title: 'Comments', doc: 'sections.md',
    html: `<code>#</code> starts a comment to the end of the line. <code>note "…"</code> is a comment that Lexdoc
      shows. Triple-quoted strings are docstrings: Lexdoc uses them to explain declarations and rules.`,
    code: `# Not part of the program
note "Shown in Lexdoc"`,
  },
];

// One line per keyword, for hover help; the section to open for more.
const W = (section, text) => ({ section, text });
export const WORDS = {
  law: W('structure', 'Starts a law. Every rule needs a law and an article above it.'),
  article: W('structure', 'An article of the law. Rules must be inside one.'),
  paragraph: W('structure', 'A paragraph, below an article.'),
  point: W('structure', 'A point, below a paragraph.'),
  chapter: W('structure', 'A chapter, between law and article.'),
  note: W('comments', 'A comment that Lexdoc shows.'),
  type: W('types', 'Declares a type: a sort of thing the law talks about.'),
  is: W('types', 'Gives the base type a type is written as.'),
  event: W('events', 'Declares an event: something that happens at a point in time.'),
  predicate: W('events', 'Declares a predicate: something that holds or not.'),
  function: W('events', 'Declares a function whose value the system provides.'),
  functional: W('events', 'An event with a value, defined by rules.'),
  observable: W('events', 'The enforcer can see this event.'),
  suppressable: W('events', 'The enforcer can see and prevent this event.'),
  causable: W('events', 'The enforcer can make this event happen.'),
  internal: W('events', 'A legal concept, defined by constitutive rules rather than observed.'),
  rule: W('rules', 'A rule: whenever the conditions hold, something follows.'),
  whenever: W('rules', 'Starts the conditions of a rule, one per line, joined by and.'),
  oblige: W('obligations', 'The conclusions shall hold whenever the conditions do.'),
  constitute: W('constitutive', 'The conclusions count as holding. They must be internal.'),
  except: W('exceptions', 'The referenced rules do not apply when the conditions hold.'),
  replace: W('exceptions', 'Switches the referenced rules off and states other conclusions instead.'),
  scope: W('exceptions', 'The referenced rules only apply where the conditions hold.'),
  fix: W('rules', 'Gives the type of variables Lex cannot infer.'),
  enforceable: W('obligations', 'How the obligation is enforced: by suppressing or causing a target.'),
  transparently: W('obligations', 'The enforcer only acts when the rule would otherwise be broken.'),
  suppressing: W('obligations', 'Enforced by preventing the target events.'),
  causing: W('obligations', 'Enforced by making the target events happen.'),
  condition: W('obligations', 'condition[i]: the i-th condition of the rule, counted from 0.'),
  conditions: W('obligations', 'All the conditions of the rule.'),
  effects: W('obligations', 'The conclusions of the rule.'),
  assume: W('refinements', 'assume fulfilled: the system meets this obligation itself. In a .rex: assume true/false fixes an event.'),
  fulfilled: W('obligations', 'assume fulfilled: the system meets this obligation without enforcement.'),
  refine: W('refinements', 'In a .rex file: names the law it refines, or defines the law\'s events by the system\'s.'),
  strengthen: W('replacing', 'The new rules must imply the replaced ones (checked with Z3).'),
  weaken: W('replacing', 'The replaced rules must imply the new ones (checked with Z3).'),
  import: W('structure', 'Imports declarations from another file.'),
  once: W('patterns', 'Pattern: the lines held at some time in the past.'),
  eventually: W('patterns', 'Pattern: the lines will hold at some time in the future.'),
  within: W('patterns', 'within 30d: no more than 30 days away.'),
  between: W('patterns', 'between 1d and 30d: at least 1 and at most 30 days away.'),
  NOT: W('formulas', 'Negation.'), AND: W('formulas', 'Both hold.'), OR: W('formulas', 'At least one holds.'),
  IMPLIES: W('formulas', 'If the left holds, so does the right.'), IFF: W('formulas', 'Both hold or neither does.'),
  EXISTS: W('formulas', 'EXISTS x. φ: φ holds for some value of x.'), FORALL: W('formulas', 'FORALL x. φ: φ holds for all values of x.'),
  ONCE: W('temporal', 'Held at some time in the past (or now). ONCE[0, 5y]: within the last five years.'),
  HISTORICALLY: W('temporal', 'Held at all times in the past (and now).'),
  PREVIOUS: W('temporal', 'Held at the previous time point.'), PREV: W('temporal', 'Held at the previous time point.'),
  SINCE: W('temporal', 'φ SINCE ψ: ψ held once, and φ has held ever since.'),
  EVENTUALLY: W('temporal', 'Will hold at some time in the future (or now).'),
  ALWAYS: W('temporal', 'Will hold at all times in the future (and now).'),
  NEXT: W('temporal', 'Will hold at the next time point.'),
  UNTIL: W('temporal', 'φ UNTIL ψ: ψ will hold, and φ holds until then.'),
  CNT: W('aggregations', 'Counts values.'), SUM: W('aggregations', 'Sums values.'), AVG: W('aggregations', 'Averages values.'),
  MIN: W('aggregations', 'The smallest value.'), MAX: W('aggregations', 'The largest value.'), MED: W('aggregations', 'The median.'),
  string: W('types', 'Strings, written "Alice".'), int: W('types', 'Integers.'), float: W('types', 'Floating-point numbers, written 3.5.'),
  bool: W('types', 'true or false.'), time: W('types', 'Points in time, written `2026-07-01 00:00:00`.'),
  span: W('types', 'Durations: 30s, 5m, 2h, 1d, 1M, 5y.'), money: W('types', 'Amounts in a currency: CHF 2.50.'),
};

// Snippets offered by completion at the start of a line. ${name} marks a field
// to fill in (Tab moves to the next).
export const SNIPPETS = [
  { label: 'rule … oblige', detail: 'obligation', snippet: 'rule "${name}"\n    whenever\n        ${condition}\n    oblige\n        ${conclusion}\n    transparently enforceable suppressing condition[0]' },
  { label: 'rule … constitute', detail: 'constitutive rule', snippet: 'rule "${name}"\n    whenever\n        ${condition}\n    constitute\n        ${concept}' },
  { label: 'rule … except', detail: 'exception', snippet: 'rule "${name}"\n    whenever\n        ${condition}\n    except\n        rule "${other}"' },
  { label: 'rule … refine', detail: 'refinement rule (.rex)', snippet: 'rule "${name}"\n    whenever\n        ${system_event}\n    refine\n        ${law_event}' },
  { label: 'event', detail: 'declaration', snippet: '${observable} event ${Name}\n    """${description}"""\n    ${arg} : ${type}' },
  { label: 'predicate', detail: 'declaration', snippet: 'internal predicate ${Name}\n    """${description}"""\n    ${arg} : ${type}' },
  { label: 'type', detail: 'declaration', snippet: 'type ${name}\n    """${description}"""' },
  { label: 'article', detail: 'section', snippet: 'article "${1}"' },
];
