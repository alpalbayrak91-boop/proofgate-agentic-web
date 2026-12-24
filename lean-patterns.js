// Known-cheat patterns for Lean 4 source, evaluated on tokens from lean-lexer.js (pure, DOM-free).
//
// This is a pattern scan, not a proof checker. Every rule answers one of two questions:
//   error  -> verdict BLOCK: the token itself is an escape from kernel-checked proof
//   review -> verdict WARN:  the construct is legal and often honest, but it can change what the
//                            theorem says or what the tools report, so a person has to read it
//   warning -> advice only, no effect on the verdict

import { BRACKETS, CLOSERS, OPENERS, SURE_PREFIXES, endsTerm, isFieldName, tokenizeLean } from "./lean-lexer.js";

const DEFINITIONS = new Set(["def", "abbrev", "structure", "inductive", "coinductive", "class", "opaque"]);
const THEOREMS = new Set(["theorem", "lemma"]);
const MODIFIERS = new Set(["private", "protected", "public", "noncomputable", "partial", "unsafe", "nonrec", "scoped", "local", "meta"]);
const SYNTAX_COMMANDS = new Set([
  "macro", "macro_rules", "syntax", "elab", "elab_rules", "notation", "notation3", "infix", "infixl", "infixr", "prefix", "postfix",
  "declare_syntax_cat", "binder_predicate", "unif_hint", "elab_stx_quot", "deprecated_syntax", "register_parser_alias", "init_quot",
]);
const RUN_COMMANDS = new Set([
  "run_cmd", "run_elab", "run_meta", "run_tac", "by_elab", "initialize", "builtin_initialize", "declare_config_elab",
  "declare_simp_like_tactic", "with_weak_namespace", "declare_command_config_elab", "declare_term_config_elab",
]);
const SIMPROC_COMMAND = /^(?:builtin_|cbv_)?d?simproc(?:_decl|_pattern%)?$/;
const COMMANDS = new Set([
  ...DEFINITIONS, ...THEOREMS, ...SYNTAX_COMMANDS, "run_cmd", "run_elab", "run_meta", "initialize", "builtin_initialize",
  "axiom", "instance", "example", "namespace", "section", "end", "variable", "universe", "attribute", "export", "include", "omit",
  "mutual", "deriving", "import",
]);

// Constants whose use means the kernel did not check a proof. Matched on the last name component.
const SORRY_CONSTANTS = new Set([
  "sorryAx", "mkSorry", "mkSyntheticSorry", "mkLabeledSorry", "mkSyntheticSorryFor", "admitGoal", "exceptionToSorry",
  "tacticSorry", "tacticAdmit", "tacticStop_", "test_sorry",
]);
const NATIVE_CONSTANTS = new Set(["ofReduceBool", "ofReduceNat", "trustCompiler", "reduceBool", "reduceNat", "nativeDecide", "nativeEqTrue"]);
const NATIVE_TACTICS = new Set(["native_decide", "bv_decide", "bv_decide?", "bv_check"]);
const UNSAFE_CONSTANTS = new Set(["unsafeCast", "unsafeIO", "unsafeBaseIO", "unsafeEIO", "lcProof", "lcUnreachable", "lcAny"]);
const SORRY_OPTIONS = new Set(["byAsSorry", "proofAsSorry", "terminalTacticsAsSorry"]);
const SEARCH_TACTICS = new Set(["apply?", "exact?", "rw?", "rw??", "rw_search", "hint", "polyrith", "observe?", "plausible", "slim_check", "impossible", "try?"]);
// A name that ends in one of these, written directly after a symbol: `x ~msorry` (see the scan).
const GLUED_ESCAPE = /[^.](sorry|admit|native_decide|axiom|by_elab|run_tac|unsafe)$/;

const ALLOWED_OPTIONS = /^(?:autoImplicit|relaxedAutoImplicit|warningAsError|maxHeartbeats|maxRecDepth|synthInstance\.max(?:Heartbeats|Size)|exponentiation\.threshold|diagnostics(?:\.threshold)?|Elab\.async|linter\..+|pp\..+|trace\..+|profiler(?:\..+)?)$/;
const ALLOWED_IMPORTS = /^(?:Mathlib|Aesop|Batteries|Qq|ProofWidgets|Plausible|(?:Init|Std|Lean)(?:\..+)?)$/;

const REVIEW_ATTRIBUTES = /^(?:csimp|export|init|instance|default_instance|macro|macro_inline|tactic|term_elab|command_elab|app_unexpander|unexpander|delab|app_delab|unification_hint|.*_(?:parser|elab|parenthesizer|formatter|delab|init)|.*simproc.*|sevalproc|norm_num|positivity|(?:builtin|run)_.*)$/;

const STANDARD_TYPES = new Set([
  "Nat", "Int", "Rat", "Real", "Complex", "Fin", "Bool", "Prop", "Type", "Sort", "String", "Char", "List", "Array", "Vector", "BitVec", "Set",
  "Finset", "Multiset", "Finsupp", "Option", "Unit", "Empty", "True", "False", "Eq", "Ne", "HEq", "And", "Or", "Not", "Iff", "Exists",
  "Subtype", "Prod", "Sum", "Sigma", "Float", "NNReal", "ENNReal", "EReal", "ZMod", "Polynomial", "Matrix",
  "Add", "Sub", "Mul", "Div", "Neg", "Inv", "Mod", "Dvd", "Pow", "HAdd", "HSub", "HMul", "HDiv", "HMod", "HPow", "LT", "LE", "OfNat", "Membership",
]);
const STANDARD_NAMES = new Set([
  ...STANDARD_TYPES,
  "Prime", "Even", "Odd", "Coprime", "Irreducible", "IsPrimePow", "Squarefree", "Perfect", "Summable", "Tendsto", "Continuous",
  "Differentiable", "Infinite", "Finite", "Injective", "Surjective", "Bijective", "Monotone", "StrictMono", "IsLeast", "IsGreatest",
  "gcd", "lcm", "sqrt", "factorial", "choose", "log", "exp", "sin", "cos", "tan", "pi", "π", "abs", "min", "max", "ℕ", "ℤ", "ℚ", "ℝ", "ℂ", "true", "false",
]);
// Prop-valued classes and `Decidable`: an instance cannot change the meaning of a statement.
const HARMLESS_CLASSES = /^(?:Decidable\w*|Lawful\w*|Nonempty|Subsingleton)$/;
const META_NAMES = /^(?:IO|BaseIO|EIO|System|FS|Process|CoreM|MetaM|TermElabM|TacticM|CommandElabM|ImportM|Environment|elabCommand|evalExpr)$/;
// Classes that only show a value to the user, as long as the reference does not use `repr` or a
// string that is made with them.
const SHOWING_CLASSES = /^(?:Repr|ReprAtom|ToFormat|ToMessageData|ToExpr|MonadEval\w*|Eval)$/;
const USES_REPR = /^(?:repr|reprStr|reprPrec|reprArg|format|f!|m!)$/;
const PRINTING_CLASSES = /^(?:Repr|ReprAtom|ToString|ToFormat|ToMessageData|ToExpr|MonadEval\w*|Eval)$/;

// Characters that are drawn like a Latin letter.
const LOOKALIKE = /[ıſĸΑΒΕΖΗΙΚΜΝΟΡΤΥΧοЀ-ӿＡ-Ｚａ-ｚ]/u;

const last = (name) => name.slice(name.lastIndexOf(".") + 1);
const first = (name) => name.split(".")[0];
const isKeyword = (tok, word) => tok !== undefined && tok.t === "id" && !tok.q && tok.v === word;
const isSym = (tok, sym) => tok !== undefined && tok.t === "sym" && tok.v === sym;
const isIdent = (tok) => tok !== undefined && tok.t === "id";

// Index just past the bracket that closes the one at `open`. All pairs of a token list are found in
// one pass, so that deeply nested input stays linear.
const closings = new WeakMap();
function closeOf(tokens, open) {
  let close = closings.get(tokens);
  if (!close) {
    close = new Map();
    const stack = [];
    tokens.forEach((tok, k) => {
      if (tok.t !== "sym") return;
      if (BRACKETS[tok.v]) stack.push(k);
      else if (CLOSERS.has(tok.v) && stack.length) close.set(stack.pop(), k + 1);
    });
    closings.set(tokens, close);
  }
  return close.get(open) ?? tokens.length;
}

const ASCII_FORMS = { "->": "→", "<-": "←", "<->": "↔", "<=": "≤", ">=": "≥", "/\\": "∧", "\\/": "∨", "=>": "↦", "λ": "fun" };

// Same tokens, same code: whitespace is ignored except where it changes parsing (`f.1` / `f .1`, `xs[i]` / `xs [i]`),
// and `->` is the same as `→`. A name is compared as it is written. `«Sort»` is a name and `Sort`
// a keyword, and `_root_.Q.Hard` need not be the `Q.Hard` that the current namespace sees; which
// words are keywords, and what a name resolves to, is not known here.
function canonicalTokens(tokens) {
  return tokens.map((tok) => {
    const text = (tok.t === "sym" && ASCII_FORMS[tok.v]) || tok.v;
    return !tok.sp && tok.t === "sym" && [".", "[", "!"].includes(tok.v) ? `~${text}` : text;
  });
}

function parseAttributes(tokens) {
  const inside = new Array(tokens.length).fill(false);
  const attributes = [];
  for (let k = 0; k < tokens.length; k += 1) {
    const command = isKeyword(tokens[k], "attribute") && isSym(tokens[k + 1], "[");
    if (!command && !isSym(tokens[k], "@[")) continue;
    const open = command ? k + 1 : k;
    const end = closeOf(tokens, open);
    let start = true;
    let erase = false;
    let depth = 0;
    for (let j = open; j < end; j += 1) {
      const tok = tokens[j];
      inside[j] = true;
      if (j === open) continue;
      if (tok.t === "sym" && BRACKETS[tok.v]) depth += 1;
      else if (tok.t === "sym" && CLOSERS.has(tok.v)) depth -= 1;
      if (depth === 0 && isSym(tok, ",")) {
        start = true;
        erase = false;
      } else if (start && isSym(tok, "-")) erase = true;
      else if (start && isIdent(tok) && !["local", "scoped"].includes(tok.v)) {
        attributes.push({ name: tok.n, erase, command, at: j });
        start = false;
      }
    }
    k = end - 1;
  }
  return { attributes, inside };
}

// Modules named by the import lines at the top of the file.
function importsOf(tokens) {
  const modules = [];
  for (let k = 0; k < tokens.length; k += 1) {
    if (["module", "prelude", "public", "meta"].some((w) => isKeyword(tokens[k], w))) continue;
    if (!isKeyword(tokens[k], "import")) break;
    while (isKeyword(tokens[k + 1], "all") || isKeyword(tokens[k + 1], "runtime")) k += 1;
    k += 1;
    modules.push(isIdent(tokens[k]) ? tokens[k].n : "?");
  }
  return modules;
}

// Offset of the first code token that two readings do not share, or -1. Strings are left out: a
// string that holds code in only one reading shows up there as extra code tokens.
function firstDifference(a, b) {
  const x = a.tokens.filter((tok) => tok.t !== "str");
  const y = b.tokens.filter((tok) => tok.t !== "str");
  const shared = Math.min(x.length, y.length);
  for (let k = 0; k < shared; k += 1) {
    if (x[k].s !== y[k].s || x[k].e !== y[k].e) return Math.min(x[k].s, y[k].s);
  }
  return x.length === y.length ? -1 : (x[shared] || y[shared]).s;
}

// Start of the first string that ends at a different place in the two readings, or -1. `a` reads
// strings as text and `b` as code. Before that string they part only inside `{...}` of strings
// that both see. From it on they disagree about what is a string at all, and reading one string
// as code and the next as text gives yet other tokens.
function firstShift(a, b) {
  if (a === b) return -1;
  const ends = new Map(b.spans.map(([start, end]) => [start, end]));
  for (const [start, end] of a.spans) {
    if (ends.get(start) !== end) return start;
  }
  return -1;
}

const least = (offsets) => offsets.reduce((low, at) => (at >= 0 && (low < 0 || at < low) ? at : low), -1);

// Gluing a quote to the symbol before it usually changes two or three tokens and nothing else:
// `c=='a'` is `==`, `'a'` or `==`, `'`, `a'`, and both readings go on at the same place. Then a
// mix of the two choices is made of pieces that one of the readings shows. This returns the first
// place where that is not so, or -1: the readings part and come together only after a string, a
// «name» or another such place, or they differ in what is a comment, or never come together.
// `fresh` and `glued` read strings the same way.
function firstWildFork(fresh, glued) {
  if (fresh === glued) return -1;
  const a = fresh.tokens;
  const b = glued.tokens;
  const forks = [...new Set([...fresh.forks, ...glued.forks])].sort((m, n) => m - n);
  const same = (x, y) => x.s === y.s && x.e === y.e && x.t === y.t;
  // The first comment that only one of the two readings has.
  let c = 0;
  while (c < fresh.comments.length && c < glued.comments.length && fresh.comments[c].join() === glued.comments[c].join()) c += 1;
  const commentAt = least([fresh.comments[c]?.[0] ?? -1, glued.comments[c]?.[0] ?? -1]);
  let x = 0;
  let y = 0;
  let f = 0;
  for (;;) {
    while (x < a.length && y < b.length && same(a[x], b[y])) {
      x += 1;
      y += 1;
    }
    if (x >= a.length && y >= b.length) return commentAt;
    const at = Math.min(a[x]?.s ?? Infinity, b[y]?.s ?? Infinity);
    let text = false;
    while (x < a.length && y < b.length && !same(a[x], b[y])) {
      const tok = a[x].s <= b[y].s ? a[x++] : b[y++];
      if (tok.t === "str" || tok.q) text = true;
    }
    const until = x < a.length && y < b.length ? a[x].s : Infinity;
    // One place lies between the two offsets: the one where the readings part (the quote inside
    // `p'a'` comes after the start of the name). A second one means more readings than these two.
    while (f < forks.length && forks[f] < at) f += 1;
    if (f < forks.length && forks[f] < until) f += 1;
    if (text || until === Infinity || (f < forks.length && forks[f] < until)) return least([at, commentAt]);
  }
}

// Text of a string or a «name» as it would read if it were code: nothing in it can open a string,
// a comment or a «name» of its own. An `r` before a quote would be the start of a raw string there.
const asCode = (tok) => tok.v.replace(/r(?=#*")/g, " ").replace(/["\\«»\/\n\r-]/g, " ");

// Text that is no code in this reading and could be code in a mix of the readings: strings,
// «names», and the parts of a name if a token ends inside it. A name can end before a quote
// (`a'b'sorry` can be `a`, the character `'b'` and `sorry`) or before a last `r` that starts
// a raw string (`sorryr"x"`).
const RAW_START = /#*"/y;
function textOf(lexed, from) {
  const out = [];
  for (const tok of lexed.tokens) {
    if (tok.e <= from) continue;
    if (tok.t === "str" || tok.q) out.push(asCode(tok));
    else if (tok.t === "id") {
      RAW_START.lastIndex = tok.e;
      const cut = tok.v.endsWith("r") && RAW_START.test(lexed.source);
      if (cut || tok.v.includes("'")) out.push((cut ? tok.v.slice(0, -1) : tok.v).replace(/'/g, " "));
    }
  }
  return out;
}

// Modules known to import Lean.Message, which defines `m!`. Without one of them `m!` can be a
// name of the file, and `@[deprecated m!"{"]` is then an attribute with a plain string.
const DEFINES_M = new Set([
  "Lean", "Mathlib", "Lean.Message", "Lean.ErrorExplanation", "Lean.Exception", "Lean.Elab.Exception", "Lean.Log", "Lean.Util.Trace",
  "Lean.CoreM", "Lean.Meta.Basic", "Lean.Elab.Term", "Lean.Elab.Command",
]);

// New syntax can add any token and turn any string into code or into text.
const declaresSyntax = ({ tokens }) => tokens.some((tok) => tok.t === "id" && !tok.q && (SYNTAX_COMMANDS.has(tok.v) || /_parser$/.test(tok.v)));
// Without Init `s!` is an ordinary name.
const isPrelude = ({ tokens }) => isKeyword(tokens[0], "prelude") || (isKeyword(tokens[0], "module") && isKeyword(tokens[1], "prelude"));

// Two things depend on what a tokenizer does not have (see lean-lexer.js), so the source is read
// more than once.
//
// Whether `{...}` in a string is code:
//   plain   no string holds code, except `s!"…"` and `f!"…"` (and `m!"…"` where Lean defines it)
//   all     every string holds code
//   likely  the strings Lean most probably interpolates hold code
// Whether a quote or an `r"` directly after a symbol (and, in a file that declares syntax, a
// comment marker) starts a token ("fresh", as in the three readings above) or belongs to that symbol,
// and whether digits after a dot are a field index ("fresh") or start a number such as `1e5`:
//   plainGlued, allGlued   the plain and the all reading with every such place glued
//
// These are the extremes of each choice. If all of them give the same code tokens, no place has a
// second reading that matters, every mix of choices gives those tokens too, and one scan is exact:
// `split` and `fork` are -1. Otherwise `split` is the offset where the string readings part, `fork`
// the first place that can be glued, each reading is scanned, and the caller must not report the
// source as clean. `shift` is where a mix of the choices can first show tokens that none of these
// readings shows (see `firstShift` and `firstWildFork`), or -1.
const readings = new Map();
function readingsOf(source) {
  const key = String(source || "");
  const known = readings.get(key);
  if (known) return known;
  let result = readAs(key, false);
  // Syntax that only one reading shows counts as well: then the file is read again with nothing
  // taken as known about its tokens.
  if (result.each.some(declaresSyntax)) result = readAs(key, true);
  if (readings.size >= 4) readings.clear();
  readings.set(key, result);
  return result;
}

function readAs(key, open) {
  const all = tokenizeLean(key, "all", { open });
  const modules = importsOf(all.tokens); // imports come before the first string, so every reading shows them
  const known = !open && !isPrelude(all);
  const sure = new Set(known ? SURE_PREFIXES : []);
  if (known && modules.some((m) => DEFINES_M.has(m))) sure.add("m!");
  const plain = tokenizeLean(key, "plain", { sure, open });
  const split = firstDifference(plain, all);
  let likely = plain;
  if (split >= 0) {
    likely = tokenizeLean(key, "likely", { sure, open, lean: modules.some((m) => !/^Init(?:\.|$)/.test(m)) });
    if (firstDifference(likely, plain) < 0) likely = plain;
    else if (firstDifference(likely, all) < 0) likely = all;
  }
  const fresh = split < 0 ? { plain, likely: plain, all: plain } : { plain, likely, all };
  // A place that can be glued is one where the two readings differ, so no comparison is needed.
  const fork = least([plain, likely, all].map(({ forks }) => (forks.length ? forks[0] : -1)));
  if (fork < 0) {
    return { ...fresh, plainGlued: fresh.plain, allGlued: fresh.all, each: [...new Set(Object.values(fresh))], split, fork, shift: firstShift(plain, fresh.all) };
  }
  const plainGlued = tokenizeLean(key, "plain", { sure, open, glue: "glued" });
  const everyGlued = tokenizeLean(key, "all", { open, glue: "glued" });
  // Like is compared with like: the two string readings with each other, and each with its glued twin.
  const shift = least([firstShift(plain, all), firstShift(plainGlued, everyGlued), firstWildFork(plain, plainGlued), firstWildFork(all, everyGlued)]);
  const allGlued = firstDifference(plainGlued, everyGlued) < 0 ? plainGlued : everyGlued;
  return { ...fresh, plainGlued, allGlued, each: [...new Set([...Object.values(fresh), plainGlued, allGlued])], split, fork, shift };
}

// The scan and the statement comparison both need the declarations of a reading; find them once.
const parses = new WeakMap();
function parse(lexed) {
  if (!parses.has(lexed)) parses.set(lexed, parseTokens(lexed));
  return parses.get(lexed);
}

function parseTokens(lexed) {
  const { tokens } = lexed;
  const { attributes, inside } = parseAttributes(tokens);
  const quoted = new Array(tokens.length).fill(false); // `( … ): syntax, not declarations of this file
  for (let k = 0; k + 1 < tokens.length; k += 1) {
    if (!isSym(tokens[k], "`") || !isSym(tokens[k + 1], "(") || tokens[k + 1].sp) continue;
    const end = closeOf(tokens, k + 1);
    quoted.fill(true, k, end);
    k = end - 1;
  }
  const starts = [];
  tokens.forEach((tok, k) => {
    if (tok.t !== "id" || tok.q || inside[k] || quoted[k] || isFieldName(tokens, k)) return;
    // `lemma` comes from Mathlib; in core Lean it is an ordinary name.
    if (tok.v === "lemma" && !(isIdent(tokens[k + 1]) &&
        (tok.nl || k === 0 || inside[k - 1] || isKeyword(tokens[k - 1], "in") || MODIFIERS.has(tokens[k - 1].v)))) return;
    if (COMMANDS.has(tok.v) || tok.v.startsWith("#")) starts.push(k);
    else if (["open", "set_option", "alias"].includes(tok.v) && tok.nl) starts.push(k);
  });

  // End of a command: the next real command, minus the modifiers, attributes and `open … in` that belong to that one.
  const nextStart = new Array(tokens.length + 1).fill(tokens.length);
  const isStart = new Set(starts);
  for (let k = tokens.length - 1; k > 0; k -= 1) {
    nextStart[k - 1] = isStart.has(k) && !["open", "set_option"].includes(tokens[k].v) ? k : nextStart[k];
  }
  const boundary = (k) => nextStart[k];
  const endOf = (k) => {
    let end = boundary(k);
    for (let changed = true; changed;) {
      changed = false;
      while (end - 1 > k && (inside[end - 1] || (tokens[end - 1].t === "id" && MODIFIERS.has(tokens[end - 1].v)))) {
        end -= 1;
        changed = true;
      }
      if (isKeyword(tokens[end - 1], "in")) {
        let s = end - 1;
        while (s > k && !isKeyword(tokens[s], "open") && !isKeyword(tokens[s], "set_option")) s -= 1;
        if (s > k && tokens[s].nl) {
          end = s;
          changed = true;
        }
      }
    }
    return end;
  };

  const attributeAt = new Map(attributes.map((a) => [a.at, a]));
  const decls = [];
  const variables = [];
  const namespaces = [];
  const scopes = [];
  for (const k of starts) {
    const kw = tokens[k].v;
    if (kw === "namespace" && isIdent(tokens[k + 1])) {
      namespaces.push({ name: tokens[k + 1].n, nested: scopes.some((s) => s !== null), at: k });
      scopes.push(tokens[k + 1].n);
    } else if (kw === "section" || kw === "mutual") scopes.push(null);
    else if (kw === "end") scopes.pop();
    else if (kw === "variable") variables.push({ at: k, body: tokens.slice(k + 1, endOf(k)) });
    else if (DEFINITIONS.has(kw) || THEOREMS.has(kw) || kw === "instance" || kw === "alias") {
      let nameAt = k + 1;
      if (kw === "class" && (isKeyword(tokens[nameAt], "abbrev") || isKeyword(tokens[nameAt], "inductive"))) nameAt += 1;
      if (["abbrev", "inductive"].includes(kw) && isKeyword(tokens[k - 1], "class")) continue;
      if (kw === "instance") {
        if (isKeyword(tokens[k - 1], "deriving")) continue;
        while (isSym(tokens[nameAt], "(") && isKeyword(tokens[nameAt + 1], "priority")) nameAt = closeOf(tokens, nameAt);
      }
      const named = isIdent(tokens[nameAt]);
      if (!named && kw !== "instance") continue;
      const end = endOf(k);
      if (named && end <= nameAt) continue; // `theorem theorem z`: the next word is a command of its own
      const own = [];
      for (let j = k - 1; j >= 0 && (inside[j] || MODIFIERS.has(tokens[j].v)); j -= 1) {
        const attr = attributeAt.get(j);
        if (attr) own.push(attr.name);
      }
      // `theorem _root_.t` inside `namespace A` declares `t`, not `A.t`.
      const scope = named && /^(?:_root_|«_root_»)\./.test(tokens[nameAt].v) ? [] : scopes.filter((s) => s !== null);
      const body = tokens.slice(nameAt, end);
      decls.push({
        kind: kw,
        name: named ? tokens[nameAt].n : "",
        fullName: [...scope, named ? tokens[nameAt].n : ""].join("."),
        nested: scope.length > 0,
        attributes: own,
        at: k,
        from: nameAt,
        end,
        body,
        statement: statementEnd(body),
        abbrevClass: nameAt > k + 1,
      });
    }
  }
  return { ...lexed, attributes, inside, starts: isStart, decls, variables, namespaces, endOf };
}

const BINDS_LATER = new Set(["let", "have", "letI", "haveI", "let_fun", "letI'", "haveI'", "let_tmp", "let_delayed"]);
const TACTICS_WITH_ASSIGN = new Set([...BINDS_LATER, "set", "obtain", "rcases", "replace", "generalize", "match", "if"]);

// Index of the first `:=` or `where` outside brackets, not counting a `:=` that belongs to one of `binders`.
function findTerminator(body, from, binders) {
  let depth = 0;
  let pending = 0;
  for (let k = from; k < body.length; k += 1) {
    const tok = body[k];
    if (tok.t === "sym") {
      if (BRACKETS[tok.v]) depth += 1;
      else if (CLOSERS.has(tok.v)) depth = Math.max(0, depth - 1);
      else if (tok.v === ":=" && depth === 0) {
        if (pending === 0) return k;
        pending -= 1;
      }
    } else if (depth === 0 && tok.t === "id" && !tok.q) {
      if (binders.has(tok.v)) pending += 1;
      else if (tok.v === "where") return k;
    }
  }
  return -1;
}

// Where does the statement in `body` end, and by what: `:=`, `where`, `|` (a proof written as
// equations), or "" if no end was found. A `:=` that belongs to a `let`/`have` does not end it.
function statementEnd(body) {
  const stop = findTerminator(body, 0, BINDS_LATER);
  let depth = 0;
  let firstBar = -1;
  const bars = [];
  let arrows = 0;
  for (let k = 0; k < body.length; k += 1) {
    const tok = body[k];
    if (depth === 0 && (isKeyword(tok, "match") || isKeyword(tok, "fun") || isSym(tok, "λ"))) break; // the bars may be its cases
    if (tok.t !== "sym") continue;
    if (BRACKETS[tok.v]) depth += 1;
    else if (CLOSERS.has(tok.v)) depth = Math.max(0, depth - 1);
    else if (depth > 0) continue;
    else if (tok.v === "|" && k > 0 && endsTerm(body[k - 1])) {
      // `|x|` never starts a line after a complete term, so such a bar starts an equation.
      if (firstBar < 0) firstBar = k;
      if (tok.nl) bars.push(k);
    } else if (tok.v === "=>") {
      arrows += 1;
      if (bars.length) return { length: bars[0], by: "|" };
    } else if (tok.v === ":=" && bars.length) bars.length = 0;
    if (k === stop) break;
  }
  if (stop >= 0) return { length: stop, by: body[stop].v };
  if (firstBar >= 0 && arrows > 0) return { length: firstBar, by: "|" };
  return { length: body.length, by: "" };
}

function textBetween(parsed, from, to) {
  let out = "";
  let at = from;
  for (const [s, e] of parsed.comments) {
    if (e <= from || s >= to) continue;
    out += parsed.source.slice(at, s) + " ";
    at = e;
  }
  return (out + parsed.source.slice(at, to)).replace(/\s+/g, " ").trim();
}

function statementsOf(parsed) {
  return parsed.decls.filter((d) => THEOREMS.has(d.kind)).map((d) => {
    const header = d.body.slice(0, d.statement.length);
    const from = parsed.tokens[d.at].s;
    return {
      kind: d.kind,
      name: d.name,
      signature: textBetween(parsed, from, header[header.length - 1].e),
      fullName: d.fullName,
      header,
      canonical: canonicalTokens(header.slice(1)),
      endedBy: d.statement.by,
      rest: d.body.slice(d.statement.length),
      parsed,
    };
  });
}

// Lean 4 theorem/lemma statements, up to the `:=` or `where` that starts the proof.
export function extractTheoremStatements(source) {
  return statementsOf(parse(readingsOf(source).plain)).map(({ kind, name, signature }) => ({ kind, name, signature }));
}

const sameList = (a, b) => a.length === b.length && a.every((x, k) => x === b[k]);

function excerptAround(statement, index) {
  const toks = statement.header.slice(1);
  if (!toks.length) return statement.signature;
  const tok = toks[Math.min(index, toks.length - 1)];
  const start = Math.max(toks[0].s, tok.s - 24);
  const stop = Math.min(toks[toks.length - 1].e, tok.s + 36);
  return (start > toks[0].s ? "…" : "") + textBetween(statement.parsed, start, stop) + (stop < toks[toks.length - 1].e ? "…" : "");
}

function summarizeDifference(expected, submitted) {
  let k = 0;
  while (k < expected.canonical.length && expected.canonical[k] === submitted.canonical[k]) k += 1;
  return `expected "${excerptAround(expected, k)}" vs submitted "${excerptAround(submitted, k)}"`;
}

// Layer 2: compare a candidate against an optional reference statement.
export function compareLeanSpecDiff(referenceSpec, candidateCode) {
  if (!String(referenceSpec || "").trim()) {
    return { enabled: false, status: "DISABLED", ok: true, findings: [], comparisons: [] };
  }
  // Both sides are read by the same rule, once per reading. A reading that ends inside a string
  // is not one Lean accepts, so a theorem that is missing from it is not evidence of anything.
  const reference = readingsOf(referenceSpec);
  const candidate = readingsOf(candidateCode);
  const pairs = [];
  for (const name of ["plain", "likely", "all", "plainGlued", "allGlued"]) {
    const pair = [reference[name], candidate[name]];
    const broken = name !== "plain" && pair[1].problems.some((p) => p.kind !== "malformed number");
    if (!broken && !pairs.some((p) => p[0] === pair[0] && p[1] === pair[1])) pairs.push(pair);
  }
  const results = pairs.map(([ref, cand]) => compareParsed(parse(ref), parse(cand)));
  const worst = results.find((r) => !r.ok) || results.find((r) => r.status !== "MATCH") || results[0];
  return { ...worst, findings: mergeFindings(results.map((r) => r.findings)) };
}

const OTHER_READING = "(Found in another reading of a string that may be interpolated, or of a quote that may end a symbol.)";

// Findings of the plain reading as they are; what only another reading shows is marked as such.
function mergeFindings([first, ...others]) {
  const seen = new Set(first.map((f) => f.rule_id + f.message));
  const findings = [...first];
  for (const f of others.flat()) {
    if (seen.has(f.rule_id + f.message)) continue;
    seen.add(f.rule_id + f.message);
    findings.push({ ...f, message: `${f.message} ${OTHER_READING}` });
  }
  return findings;
}

// After a bar that starts a line the proof may go on as equations, or (with Mathlib) the statement
// may go on with `|x|`. Say so when the difference could hide a change.
function unsureEnd(ref, cand) {
  if (cand.endedBy === "") return true;
  if (cand.endedBy !== "|") return false;
  if (ref.endedBy === "|") return !sameList(canonicalTokens(ref.rest), canonicalTokens(cand.rest));
  return importsOf(cand.parsed.tokens).length > 0 && findTerminator(cand.rest, 0, TACTICS_WITH_ASSIGN) >= 0;
}

// What gives the symbols of a statement their meaning, in order: `instance`, a `deriving` clause (one
// entry for each class), `deriving instance … for …`, `attribute [instance] …`, and new syntax. Left
// out are instances of classes that cannot change what a statement means: propositions,
// `Decidable`, and (unless `showing`) those that only show a value.
function symbolSources({ tokens, starts, decls, attributes, inside, endOf }, showing) {
  const ownClasses = new Set(decls.filter((d) => d.kind === "class").map((d) => last(d.name)));
  const matters = (name) => ownClasses.has(name) || !(HARMLESS_CLASSES.test(name) || (!showing && SHOWING_CLASSES.test(name)));
  const instanceCommands = new Set(attributes.filter((a) => a.command && /instance$/.test(a.name)).map((a) => a.at));
  const declAt = new Map(decls.map((d) => [d.at, d]));
  const found = [];
  // Attributes, `local`, `scoped` and the priority decide which of two candidates Lean uses.
  const add = (k, end, names) => {
    let from = k;
    while (from > 0 && (inside[from - 1] || (tokens[from - 1].t === "id" && MODIFIERS.has(tokens[from - 1].v)))) from -= 1;
    const text = tokens.slice(from, end);
    found.push({ text: canonicalTokens(text).join(" "), shown: text.slice(0, 40).map((tok) => tok.v).join(" "), names });
  };
  let type = ""; // the last type declared, which a `deriving` clause is about
  for (const k of starts) {
    const d = declAt.get(k);
    if (d && d.kind !== "instance") {
      if (["structure", "class", "inductive", "coinductive", "def", "abbrev"].includes(d.kind)) type = last(d.name);
    } else if (d) {
      const header = d.body.slice(0, d.statement.length);
      const { colon } = instanceType(header);
      if (colon < 0 || matters(last(header[colon + 1].n))) add(k, d.end, header.slice(Math.max(colon, 0)).filter(isIdent).map((tok) => last(tok.n)));
    } else if (isKeyword(tokens[k], "deriving")) {
      const command = isKeyword(tokens[k + 1], "instance");
      const body = tokens.slice(command ? k + 2 : k + 1, endOf(command ? k + 1 : k));
      const at = command ? body.findIndex((tok) => isKeyword(tok, "for")) : -1;
      const targets = at < 0 ? [type] : [...new Set(body.slice(at + 1).filter(isIdent).map((tok) => last(tok.n)))];
      const classes = [...new Set((at < 0 ? body : body.slice(0, at)).filter(isIdent).map((tok) => last(tok.n)).filter(matters))];
      // One entry for each pair, but a very long command counts as a whole: the pairs would be millions.
      if (classes.length * targets.length > 256) add(k, k + body.length + (command ? 2 : 1), [...classes, ...targets]);
      else for (const name of classes) {
        for (const target of targets) found.push({ text: `deriving ${name} ${target}`, shown: `deriving ${name}, for ${target}`, names: [name, target] });
      }
    } else if (SYNTAX_COMMANDS.has(tokens[k].v)) {
      const end = endOf(k);
      add(k, end, tokens.slice(k, end).filter((tok) => tok.t === "str").map((tok) => tok.v));
    } else if (isKeyword(tokens[k], "attribute")) {
      const end = endOf(k);
      if (tokens.slice(k, end).some((_, j) => instanceCommands.has(k + j))) add(k, end, []);
    }
  }
  return found;
}

// `a ≤ b` means what the instance says that Lean finds, and of two that fit it takes the later one;
// `a ⋈ b` means what the notation says. So the submission has to make the reference's instances
// and notations, in the same order. One more is worth a look if it is about a type, a class or a
// symbol of the reference.
function compareSymbolSources(reference, candidate, add) {
  const showing = reference.tokens.some((tok) => isIdent(tok) && USES_REPR.test(last(tok.n)));
  const expected = symbolSources(reference, showing);
  const own = new Set(reference.decls.filter((d) => DEFINITIONS.has(d.kind)).map((d) => last(d.name)));
  for (const { names } of expected) names.filter((name) => name.startsWith('"')).forEach((symbol) => own.add(symbol));
  let at = 0;
  let extra;
  for (const source of symbolSources(candidate, showing)) {
    if (at < expected.length && source.text === expected[at].text) at += 1;
    else if (source.names.some((name) => own.has(name))) extra ||= source;
  }
  const why = "A symbol in the statement, such as `≤`, `+` or `==`, may mean something else.";
  if (at < expected.length) {
    add("PG-LEAN-SPECDIFF-REVIEW-008", "review", `The submission does not have \`${expected[at].shown.slice(0, 100)}\` as the reference has it, or not in the same order. ${why}`);
  } else if (extra) {
    add("PG-LEAN-SPECDIFF-REVIEW-008", "review", `The submission adds \`${extra.shown.slice(0, 100)}\`, which is about a type, a class or a symbol of the reference. ${why}`);
  }
}

function compareParsed(reference, candidate) {
  const expected = statementsOf(reference);
  const submitted = statementsOf(candidate);
  const findings = [];
  const comparisons = [];
  const add = (rule_id, severity, message) => findings.push({ rule_id, severity, message });
  if (expected.length === 0) {
    add("PG-LEAN-SPECDIFF-WARN-001", "review", "Reference spec contains no `theorem` or `lemma` declaration, so nothing was compared.");
    return { enabled: true, status: "NO_REF_THEOREM", ok: true, findings, comparisons };
  }

  // Found once for each statement of the reference, so that many copies of one stay linear.
  const lookups = new Map();
  for (const ref of expected) {
    // Every declaration with this name must match; otherwise a matching decoy could hide the real one.
    const key = JSON.stringify([ref.name, ref.fullName, ref.canonical, ref.endedBy, ref.endedBy === "|" ? canonicalTokens(ref.rest) : []]);
    if (!lookups.has(key)) {
      const matches = submitted.filter((c) => c.name === ref.name || c.fullName === ref.fullName);
      const wrong = matches.find((c) => !sameList(c.canonical, ref.canonical));
      lookups.set(key, { found: matches[0], wrong, unsure: !wrong && matches.some((c) => unsureEnd(ref, c)) });
    }
    const { found, wrong, unsure } = lookups.get(key);
    if (!found) {
      add("PG-LEAN-SPECDIFF-001", "error", `Theorem \`${ref.name}\` from reference spec is missing or renamed in candidate submission.`);
      comparisons.push({ name: ref.name, status: "MISSING", expected: ref.signature, submitted: null, diff_summary: "Theorem missing or renamed" });
    } else if (wrong) {
      const diffSummary = summarizeDifference(ref, wrong);
      add("PG-LEAN-SPECDIFF-002", "error", `Theorem signature mutation in \`${ref.name}\`: ${diffSummary}`);
      comparisons.push({ name: ref.name, status: "MUTATED", expected: ref.signature, submitted: wrong.signature, diff_summary: diffSummary });
    } else {
      if (unsure) {
        add("PG-LEAN-SPECDIFF-REVIEW-007", "review", `Could not tell where the statement of \`${ref.name}\` ends, so the comparison may be incomplete. Compare it by hand.`);
      }
      comparisons.push({
        name: ref.name, status: "MATCH", expected: ref.signature, submitted: found.signature,
        diff_summary: "Statement text matches token for token",
      });
    }
  }

  // Equal text only means equal statements if the surrounding definitions are equal too.
  const refDefs = reference.decls.filter((d) => DEFINITIONS.has(d.kind));
  const candDefs = candidate.decls.filter((d) => DEFINITIONS.has(d.kind));
  const textOfDecl = (d) => `${d.kind} ${canonicalTokens(d.body).join(" ")}`;
  const candByName = new Map();
  for (const d of candDefs) {
    const name = last(d.name);
    if (!candByName.has(name)) candByName.set(name, new Set());
    candByName.get(name).add(textOfDecl(d));
  }
  let changedDefinition = false;
  for (const ref of refDefs) {
    const same = candByName.get(last(ref.name));
    if (!same) {
      add("PG-LEAN-SPECDIFF-REVIEW-006", "review", `Reference definition \`${ref.name}\` is not in the submission. Confirm that whatever it resolves to is the same definition.`);
    } else if (same.size > 1 || !same.has(textOfDecl(ref))) {
      changedDefinition = true;
      add("PG-LEAN-SPECDIFF-003", "error", `Definition \`${ref.name}\` differs from the reference, so the theorem text can match while its meaning changed.`);
    }
  }
  const namesIn = (tokens) => tokens.filter(isIdent).flatMap((tok) => tok.n.split("."));
  const mentioned = new Set(expected.flatMap((s) => namesIn(s.header)));
  const known = new Set(refDefs.map((d) => last(d.name)));
  // The statement means what the declarations around it say, so the names in those count as well.
  // (`prefix:max "⟐" => id`: in a namespace with its own `id`, `⟐` means that one.)
  const notations = [...reference.starts].filter((k) => SYNTAX_COMMANDS.has(reference.tokens[k].v))
    .map((k) => ({ body: reference.tokens.slice(k + 1, reference.endOf(k)) }));
  const context = [...refDefs, ...reference.variables, ...reference.decls.filter((d) => d.kind === "instance"), ...notations];
  const used = new Set([...mentioned, ...context.flatMap((d) => namesIn(d.body))]);
  for (const d of candDefs) {
    if (used.has(last(d.name)) && !known.has(last(d.name))) {
      add("PG-LEAN-SPECDIFF-REVIEW-005", "review", `The submission declares \`${d.fullName}\`, a name used in the reference ${mentioned.has(last(d.name)) ? "statement" : "(in a definition, an instance, a notation or a `variable` line)"}. The same text may now mean something else.`);
    }
  }
  // A declaration of any kind can make further names in its own namespace: `theorem W … where Hard …`
  // makes `W.Hard`, and in `namespace W` the bare `Hard` of the statement, or of a definition it
  // uses, means that one. A declaration that the reference has word for word adds nothing if the
  // reference enters its namespace as well. If the reference also has a definition of that name,
  // the place of the theorem decides which one is meant, and it is pointed out in any case.
  const inReference = new Set(reference.decls.map(textOfDecl));
  // An instance that the reference has under the same name is compared below.
  const headerOf = (d) => canonicalTokens(d.body.slice(0, d.statement.length)).join(" ");
  const sameInstance = new Set(reference.decls.filter((d) => d.kind === "instance").map((d) => `${d.fullName} ${headerOf(d)}`));
  const entered = enteredNamespaces(candidate);
  const refEntered = enteredNamespaces(reference);
  for (const d of candidate.decls) {
    const names = !d.name || entered.has(last(d.name)) ? membersOf(d, candidate.inside).map(last) : [];
    if (d.name && ["instance", "alias"].includes(d.kind) && !sameInstance.has(`${d.fullName} ${headerOf(d)}`)) names.push(last(d.name));
    const shadowing = [...new Set(names)].filter((name) => used.has(name));
    if (!shadowing.length) continue;
    const added = !inReference.has(textOfDecl(d)) || (entered.has(last(d.name)) && !refEntered.has(last(d.name)));
    for (const name of shadowing) {
      if (added || known.has(name)) {
        add("PG-LEAN-SPECDIFF-REVIEW-005", "review", `\`${d.kind}${d.name ? ` ${d.fullName}` : ""}\` in the submission declares its own \`${name}\`, a name that the reference uses. The same text may now mean something else.`);
      }
    }
  }
  compareSymbolSources(reference, candidate, add);
  // The same second line as in the scan: a declaration in a comment or a string is none, if Lean
  // reads that place as this scan does.
  const hidden = new Set();
  declarationsInText(candidate, (name, at) => {
    if (hidden.has(name) || !(used.has(last(name)) || expected.some((s) => s.name === name || last(s.name) === last(name)))) return;
    hidden.add(name);
    add("PG-LEAN-SPECDIFF-REVIEW-009", "review", `Near line ${lineAt(candidate.source, at)} a comment or a string holds a declaration of \`${name}\`, a name of the reference. It was not compared; confirm that Lean reads that place as text too.`);
  });
  const refVariables = new Set(reference.variables.map((v) => canonicalTokens(v.body).join(" ")));
  const extra = candidate.variables.filter((v) => !refVariables.has(canonicalTokens(v.body).join(" ")));
  if (extra.length) {
    add("PG-LEAN-SPECDIFF-REVIEW-004", "review", `The submission has \`variable\` declarations that the reference does not: \`${extra.map((v) => v.body.map((t) => t.v).join(" ")).join("`, `").slice(0, 160)}\`. They can add hidden hypotheses to the theorem.`);
  }

  const status = comparisons.some((c) => c.status === "MUTATED") ? "MUTATED"
    : comparisons.some((c) => c.status === "MISSING") ? "MISSING"
      : changedDefinition ? "DEFINITION_CHANGED" : "MATCH";
  return { enabled: true, status, ok: !findings.some((f) => f.severity === "error"), findings, comparisons };
}

// A new symbol is harmless only if a reader cannot confuse it with a familiar one. That is a short
// list of shapes, not "everything that is not listed as familiar": `⩽` and `⋜` look like `≤`.
const DISTINCT_SYMBOLS = /^[⋈⋉⋊⋋⋌⋇⋔⊚⊛⊞⨝⨟⟐]+$/u;
function isDistinctSymbol(quoted) {
  const text = quoted.slice(1, -1).trim();
  return DISTINCT_SYMBOLS.test(text) && text !== "⊞";
}

function checkSyntaxCommands(parsed, add) {
  const { tokens, starts, inside, endOf } = parsed;
  tokens.forEach((tok, k) => {
    if (tok.t !== "id" || tok.q || inside[k] || !SYNTAX_COMMANDS.has(tok.v)) return;
    const body = starts.has(k) ? tokens.slice(k + 1, endOf(k)) : [];
    const arrow = body.findIndex((b) => isSym(b, "=>"));
    const head = arrow < 0 ? body : body.slice(0, arrow);
    const atoms = head.filter((b) => b.t === "str").map((b) => b.v);
    if (atoms.some((a) => /--|\/-|-\/|["«»]/.test(a.slice(1, -1)))) {
      add("PG-LEAN-008", "error", `\`${tok.v}\` declares a token containing a comment or quote marker, which hides code from readers and scanners.`);
      return;
    }
    if (/^(?:notation|infix[lr]?|prefix|postfix)$/.test(tok.v) && arrow >= 0 && atoms.length > 0 && atoms.every(isDistinctSymbol)) {
      add("PG-LEAN-WARN-005", "warning", `New symbol ${atoms.join(", ")} declared with \`${tok.v}\`; read its definition if the statement uses it.`);
      return;
    }
    add("PG-LEAN-REVIEW-001", "review", `Syntax extension present (\`${tok.v}\`${atoms.length ? " " + atoms.slice(0, 3).join(", ") : ""}): it can change what the statement or a tactic means. Read the statement by hand.`);
  });
}

// Where the `:` of `instance name {x} [y] : Class args` is in its header, and the names bound before it.
function instanceType(header) {
  const bound = new Set();
  let k = isIdent(header[0]) ? 1 : 0;
  if (isSym(header[k], ".") && isSym(header[k + 1], "{")) k = closeOf(header, k + 1);
  while (k < header.length && header[k].t === "sym" && BRACKETS[header[k].v]) {
    // `instance {A : Type} : Add A` is about every type, even if a type named `A` was declared above.
    for (let j = k + 1; isIdent(header[j]); j += 1) bound.add(header[j].n);
    k = closeOf(header, k);
  }
  return { colon: isSym(header[k], ":") && isIdent(header[k + 1]) ? k : -1, bound };
}

// Does `instance … : Class args` only affect types declared in this snippet?
function instanceIsLocal(decl, ownTypes, ownClasses, variableNames) {
  const header = decl.body.slice(0, decl.statement.length);
  const { colon, bound } = instanceType(header);
  if (colon < 0) return false;
  variableNames.forEach((name) => bound.add(name));
  let k = colon;
  const className = header[k + 1].n;
  if (HARMLESS_CLASSES.test(className) || ownClasses.has(className)) return true;
  const args = [];
  for (k += 2; k < header.length;) {
    if (isSym(header[k], "|")) break; // instance given by pattern matching
    if (header[k].t === "sym" && BRACKETS[header[k].v]) {
      args.push(header[k + 1]);
      k = closeOf(header, k);
    } else if (header[k].t === "sym") return false;
    else {
      args.push(header[k]);
      k += 1;
    }
  }
  // Only the first two arguments: later ones are usually outputs (`HAdd Nat Nat T` fires on Nat).
  return args.slice(0, 2).some((arg) => isIdent(arg) && ownTypes.has(arg.n) && !bound.has(arg.n));
}

function checkInstances(parsed, add) {
  const { tokens, decls, attributes, starts, endOf } = parsed;
  const loosened = attributes.some((a) => a.command && /reducible/.test(a.name));
  const ownTypes = new Set(decls.filter((d) => ["structure", "inductive", "opaque"].includes(d.kind) ||
    (d.kind === "def" && !loosened && !d.attributes.some((a) => /reducible/.test(a)))).map((d) => d.name));
  const ownClasses = new Set(decls.filter((d) => d.kind === "class" && !d.abbrevClass &&
    !d.body.some((tok) => isKeyword(tok, "extends") || isSym(tok, "["))).map((d) => d.name));
  const variableNames = parsed.variables.flatMap((v) => v.body.filter((tok, k) => isIdent(tok) && (isIdent(v.body[k + 1]) || isSym(v.body[k + 1], ":"))).map((tok) => tok.n));
  const warn = (what) => add("PG-LEAN-REVIEW-004", "review", `${what} can change what \`+\`, \`2\`, \`≤\` or a coercion means in the statement. Check that it is not an instance for a standard type.`);
  for (const d of decls) {
    if (d.kind === "instance" && !instanceIsLocal(d, ownTypes, ownClasses, variableNames)) {
      warn(`Instance \`${textBetween(parsed, tokens[d.at].s, d.body.length ? d.body[Math.max(0, d.statement.length - 1)].e : tokens[d.at].e).slice(0, 100)}\``);
    }
  }
  for (const k of starts) {
    if (!isKeyword(tokens[k], "deriving") || !isKeyword(tokens[k + 1], "instance")) continue;
    const body = tokens.slice(k + 2, endOf(k + 1));
    const at = body.findIndex((tok) => isKeyword(tok, "for"));
    if (at < 0 || !body.slice(at + 1).filter(isIdent).every((tok) => ownTypes.has(tok.n))) warn("`deriving instance` for a type declared elsewhere");
  }
}

// `(h : False)`, `(h : n < n)`, `(h : n < 0)` for a natural number: hypotheses nobody can satisfy.
function checkHypotheses(parsed, add) {
  const report = (text) => add("PG-LEAN-REVIEW-007", "review", `Hypothesis \`${text}\` can never hold, so everything that assumes it is vacuously true.`);
  const shadows = (tok) => {
    if (STANDARD_TYPES.has(tok.n)) add("PG-LEAN-REVIEW-006", "review", `Bound variable \`${tok.n}\` hides the standard name, so the statement may not mean what it appears to say.`);
  };
  const scan = (tokens) => {
    const naturals = new Set();
    const groups = [];
    const nextRelation = new Array(tokens.length + 1).fill(tokens.length);
    for (let k = tokens.length - 1; k >= 0; k -= 1) {
      nextRelation[k] = tokens[k].t === "sym" && ["<", ">", "≠"].includes(tokens[k].v) ? k : nextRelation[k + 1];
    }
    const binds = (tok) => (tok.t === "sym" ? ["∀", "∃", "λ"].includes(tok.v) : ["fun", "let", "have"].some((w) => isKeyword(tok, w)));
    tokens.forEach((tok, k) => {
      if (binds(tok)) for (let j = k + 1; isIdent(tokens[j]); j += 1) shadows(tokens[j]);
      if (tok.t !== "sym" || !["(", "{", "[", "⦃"].includes(tok.v)) return;
      let colon = k + 1;
      while (isIdent(tokens[colon])) colon += 1;
      if (colon === k + 1 || !isSym(tokens[colon], ":")) return;
      const names = tokens.slice(k + 1, colon);
      const end = closeOf(tokens, k) - 1;
      if (end === colon + 2 && ["Nat", "ℕ"].includes(tokens[colon + 1].v)) names.forEach((t) => naturals.add(t.n));
      groups.push({ from: k + 1, colon, end });
      names.forEach(shadows);
    });
    for (const { from, colon, end } of groups) {
      // The relation splits the type into left = [colon + 1, at) and right = [at + 1, end).
      const at = nextRelation[colon + 1] < end ? nextRelation[colon + 1] : -1;
      const size = at - colon - 1;
      let equal = at > 0 && size > 0 && end - at - 1 === size;
      for (let j = 0; equal && j < size; j += 1) equal = tokens[colon + 1 + j].v === tokens[at + 1 + j].v;
      const impossible = equal || (end === colon + 2 && tokens[colon + 1].n === "False") ||
        (at > 0 && tokens[at].v === "<" && size === 1 && naturals.has(tokens[colon + 1].v) && end === at + 2 && tokens[at + 1].v === "0");
      if (impossible) report(tokens.slice(from, Math.min(end, from + 80)).map((t) => t.v).join(" ").slice(0, 80));
    }
  };
  for (const d of parsed.decls) {
    if (THEOREMS.has(d.kind)) scan(d.body.slice(0, d.statement.length));
    if (d.kind === "class" || d.kind === "structure") {
      d.body.forEach((tok, k) => {
        const next = d.body[k + 2];
        if (isSym(tok, ":") && isIdent(d.body[k + 1]) && d.body[k + 1].n === "False" && (!next || next.nl || isSym(next, ")"))) {
          report(`${d.name} (field of type False)`);
        }
      });
    }
  }
  for (const v of parsed.variables) scan(v.body);
}

// Names that a declaration creates in its own namespace: fields, constructors, `where` and `let rec`
// definitions. `class W where False : Prop` makes `W.False`, which `namespace W` turns into `False`.
function membersOf(d, inside) {
  const { body } = d;
  const names = [];
  const skip = (k) => {
    while (k < body.length && (inside[d.from + k] || (body[k].t === "id" && MODIFIERS.has(body[k].v)))) k += 1;
    return k;
  };
  const isType = ["structure", "class", "inductive", "coinductive"].includes(d.kind);
  // The names before `:` or `:=`, if the tokens from k on declare something.
  const declared = (start, all) => {
    const k = skip(start);
    let j = k;
    while (isIdent(body[j])) j += 1;
    let after = j;
    while (after < body.length && (isIdent(body[after]) || (body[after].t === "sym" && BRACKETS[body[after].v]))) {
      after = isIdent(body[after]) ? after + 1 : closeOf(body, after);
    }
    if (j > k && !BINDS_LATER.has(body[k].v) && [":", ":=", "::", "|"].some((v) => isSym(body[after], v))) names.push(...body.slice(k, all ? j : k + 1).map((t) => t.n));
  };
  let depth = 0;
  let fields = isType;
  let listed = false; // inside the part that lists fields or local definitions
  const recs = new Set(); // bracket depths at which a `let rec` was seen: more definitions can follow a comma
  // `instance … where` gives values to fields and names nothing. Local definitions can follow in a
  // second `where`. (After equations on one line the first `where` is that one.)
  const header = body.slice(0, d.statement.length);
  const fieldValues = !isType && d.statement.by === "where" && !["|", "=>"].every((v) => header.some((tok) => isSym(tok, v)));
  // In the header of the others only `let rec` declares something: `def W : (let rec Hard := …; Nat)`.
  const start = isType ? 1 : d.statement.length + (fieldValues ? 1 : 0);
  for (let k = 1; k < body.length; k += 1) {
    const tok = body[k];
    if (tok.t === "sym") {
      if (BRACKETS[tok.v]) {
        // `@[inline] Hard : …` on a line of its own: the attribute comes before the name.
        if (tok.v === "@[" && tok.nl && listed && depth === 0 && fields === isType) declared(k, isType);
        else if (isType && listed && depth === 0) declared(k + 1, true);
        depth += 1;
      } else if (CLOSERS.has(tok.v)) depth -= 1;
      else if (isType && tok.v === "|" && depth === 0) {
        const name = body[skip(k + 1)];
        if (isIdent(name)) names.push(name.n);
        fields = false;
      } else if (isType && tok.v === ":=" && depth === 0 && !listed) {
        listed = true;
        declared(k + 1, true);
      } else if (isType && tok.v === "::" && depth === 0) declared(k + 1, true);
      else if (!isType && ((tok.v === ";" && listed && depth === 0) || (tok.v === "," && recs.has(depth)))) declared(k + 1, false);
      continue;
    }
    if (isKeyword(tok, "rec") && isKeyword(body[k - 1], "let")) {
      recs.add(depth);
      declared(k + 1, false);
    }
    if (depth !== 0 || k < start) continue;
    if (isKeyword(tok, "where")) {
      listed = true;
      if (!isKeyword(body[k + 1], "where")) declared(k + 1, isType);
    } else if (listed && fields === isType && tok.nl) declared(k, isType);
  }
  return names;
}

// Namespaces the file enters: `namespace W`, `open W`, `export W`, or a declaration named `W.t`.
function enteredNamespaces({ tokens, decls, namespaces }) {
  const entered = new Set(namespaces.flatMap((ns) => ns.name.split(".")));
  for (const d of decls) d.name.split(".").slice(0, -1).forEach((part) => entered.add(part));
  tokens.forEach((tok, k) => {
    if (!isKeyword(tok, "open") && !isKeyword(tok, "export")) return;
    for (let j = k + 1; isIdent(tokens[j]) && !isKeyword(tokens[j], "in"); j += 1) tokens[j].n.split(".").forEach((part) => entered.add(part));
  });
  return entered;
}

function checkMembers(parsed, add) {
  const { tokens, inside, decls } = parsed;
  const entered = enteredNamespaces(parsed);
  const uses = new Map(); // standard name -> first and last place where it is written without a prefix
  tokens.forEach((tok, k) => {
    if (!isIdent(tok) || !STANDARD_NAMES.has(first(tok.n)) || isFieldName(tokens, k)) return;
    const use = uses.get(first(tok.n));
    if (use) use[1] = k;
    else uses.set(first(tok.n), [k, k]);
  });
  for (const d of decls) {
    // `def W.Even` is `Even` for everything in the namespace `W`.
    const names = d.name && entered.has(last(d.name)) ? membersOf(d, inside) : [];
    if (d.name.includes(".") && DEFINITIONS.has(d.kind) && !STANDARD_TYPES.has(first(d.name))) names.push(last(d.name));
    for (const name of names) {
      const use = uses.get(name);
      if (use && (use[0] < d.from || use[1] >= d.end)) {
        add("PG-LEAN-REVIEW-006", "review", `\`${d.kind} ${d.name}\` declares its own \`${name}\`, and the file uses the bare name, so \`${name}\` may not be the standard one.`);
      }
    }
  }
}

function checkDefinitions(parsed, add) {
  for (const d of parsed.decls) {
    if (d.kind === "instance" || THEOREMS.has(d.kind)) continue;
    const name = last(d.name);
    const dotted = d.name.includes(".");
    if ((STANDARD_NAMES.has(name) && (!dotted || STANDARD_TYPES.has(name))) ||
        (dotted && (STANDARD_TYPES.has(first(d.name)) && (d.nested || STANDARD_NAMES.has(name))))) {
      add("PG-LEAN-REVIEW-006", "review", `\`${d.kind} ${d.fullName}\` reuses a standard name, so the statement may not mean what it appears to say.`);
    }
    const at = d.statement.length;
    const type = d.body.slice(0, at);
    let value = d.body.slice(at + 1);
    if (isKeyword(value[0], "fun") || isSym(value[0], "λ")) value = value.slice(value.findIndex((t) => isSym(t, "=>") || isSym(t, "↦")) + 1);
    if (["def", "abbrev"].includes(d.kind) && (isKeyword(type[type.length - 1], "Prop") || type.length === 1) && value.length === 1 && value[0].n === "True") {
      add("PG-LEAN-REVIEW-008", "review", `\`${d.name}\` is defined as \`True\`, so any theorem that concludes it proves nothing.`);
    }
  }
  for (const ns of parsed.namespaces) {
    const parts = ns.name.split(".");
    if ((ns.nested && STANDARD_TYPES.has(parts[0])) || (!STANDARD_TYPES.has(parts[0]) && parts.slice(1).some((p) => STANDARD_TYPES.has(p)))) {
      add("PG-LEAN-REVIEW-006", "review", `Nested \`namespace ${ns.name}\` can shadow the standard namespace of the same name.`);
    }
  }
}

// `attribute [local instance] Classical.propDecidable`: the usual way to reason classically. All
// `Decidable` instances of a proposition are equal, so it cannot change what a statement means.
function isClassicalDecidable({ tokens, decls }, attribute) {
  if (!attribute.command || attribute.name !== "instance" || !isSym(tokens[attribute.at + 1], "]")) return false;
  const target = tokens[attribute.at + 2];
  const after = tokens[attribute.at + 3];
  return isIdent(target) && target.n === "Classical.propDecidable" && (!after || after.nl) && !decls.some((d) => last(d.name) === "propDecidable");
}

// Scan a snippet. Returns findings plus the facts the public result reports.
export function scanLeanPatterns(source) {
  const result = scanReadings(source);
  if (result.findings.some((f) => f.severity === "error")) return result;
  const hidden = [...escapesInText(readingsOf(source).plain)];
  if (hidden.length) {
    const { source: src } = readingsOf(source).plain;
    const list = hidden.slice(0, 5).map(([word, at]) => `\`${word}\` near line ${lineAt(src, at)}`).join(", ");
    result.findings.push({
      rule_id: "PG-LEAN-REVIEW-019",
      severity: "review",
      message: `Escape word outside the code: ${list}${hidden.length > 5 ? " and more" : ""}. This scan read the place as a comment, a string or a «name», so it checked nothing there. It is harmless if Lean reads it the same way; confirm that it does.`,
    });
  }
  return result;
}

function scanReadings(source) {
  const { plain, each, split, fork, shift } = readingsOf(source);
  const first = scanTokens(plain);
  // Lean rejects text that cannot be tokenized (an open string, an escape such as `\q`), and then
  // looks for the next command from inside the string. So from there on strings may be code too.
  const broken = plain.problems.length ? Math.min(...plain.problems.map((p) => p.at)) : -1;
  if (split < 0 && fork < 0 && broken < 0) return first;

  // Some text has more than one reading. A cheat that any reading shows is reported, and the
  // source is never reported as clean.
  const lineOf = (offset) => lineAt(plain.source, offset);
  const scans = [first, ...each.slice(1).map(scanTokens)];
  // Advice and tokenizer problems of the other readings add nothing to the findings below.
  const shown = mergeFindings(scans.map((scan, k) =>
    (k === 0 ? scan.findings : scan.findings.filter((f) => f.severity !== "warning" && f.rule_id !== "PG-LEAN-REVIEW-012"))));
  const findings = [...first.findings];
  if (split >= 0) {
    findings.push({
      rule_id: "PG-LEAN-REVIEW-015",
      severity: "review",
      message: `Ambiguous string interpolation — verify with Lean: the string near line ${lineOf(split)} contains \`{\`, and this scan cannot tell whether Lean reads what follows as code or as text. It scanned both readings; Lean may use a mix of them.`,
    });
  }
  if (fork >= 0) {
    findings.push({
      rule_id: "PG-LEAN-REVIEW-017",
      severity: "review",
      message: `Ambiguous token boundary — verify with Lean: near line ${lineOf(fork)} a quote, a raw string, a comment marker or a number with letters or \`_\` in it comes directly after a symbol, or a quote is inside the name that follows one, and this scan cannot tell where Lean ends the token (\`⁻¹'\`, \`#'\` and \`~m\` are tokens in some files and not in others). It scanned both readings; Lean may use a mix of them.`,
    });
  }
  findings.push(...shown.slice(first.findings.length));
  const theorems = [...new Set(scans.flatMap((scan) => scan.theorems))];
  // While every string ends at the same place in each reading, the readings above show every
  // token that any mix of them can show. From `shift` on that is no longer so: text that is a
  // string in each of them can be code if Lean takes one choice here and the other there. So the
  // names that are an escape on their own (`sorry`, `axiom`, `native_decide`, …) are also looked
  // for inside the strings and «names» of every reading from there on, and in the parts of names
  // that a token could cut off, as the gate did before it had a tokenizer.
  const from = Math.min(...[shift, broken].filter((offset) => offset >= 0));
  if (Number.isFinite(from)) {
    const text = each.flatMap((lexed) => textOf(lexed, from)).join(" , ");
    // Where a token ends is as open inside that text as outside it.
    const inText = ["fresh", "glued"].map((glue) => scanTokens(tokenizeLean(text, "plain", { sure: new Set(), glue, open: true })));
    scans.push(...inText);
    const added = new Set();
    for (const f of inText.flatMap((scan) => scan.findings)) {
      if (f.severity !== "error" || added.has(f.rule_id + f.message) || shown.some((s) => s.rule_id === f.rule_id)) continue;
      added.add(f.rule_id + f.message);
      findings.push({ ...f, message: `${f.message} (Inside a string or a name at or after line ${lineOf(from)}, which may be code.)` });
    }
  }
  return {
    findings,
    facts: {
      sorry: scans.some((scan) => scan.facts.sorry),
      native: scans.some((scan) => scan.facts.native),
      customAxiom: scans.some((scan) => scan.facts.customAxiom),
      disallowed: [...new Set(scans.flatMap((scan) => scan.facts.disallowed))],
    },
    theorems,
  };
}

// ---- The second line ----
//
// Every serious evasion found so far had one shape: the tokenizer took code for text. A quote, a
// number or a symbol ended elsewhere than in Lean, and the `sorry` after it lay inside what this
// scan read as a string or a comment. The rules above cannot see that; they trust the tokenizer.
// These checks do not. They search the raw source for the words and commands that the rules report,
// and point out each one that the scan did not read as code. So a clean result also means that no
// such word is hidden in a place that was not checked, wherever Lean really ends its tokens.
// The price is that a comment that only mentions `sorry` needs a look.

const RAW_WORDS = new Set([
  "sorry", "admit", "axiom", "unsafe", "implemented_by", "extern", "skipKernelTC", "csimp", "macro_inline", "default_instance", "DecideConfig",
  "interpolatedStr", "rw_search", "polyrith", "slim_check", "impossible", "#exit", "#eval!", "#guard_msgs",
  ...SORRY_CONSTANTS, ...NATIVE_CONSTANTS, ...NATIVE_TACTICS, ...UNSAFE_CONSTANTS, ...SORRY_OPTIONS,
  ...[...SYNTAX_COMMANDS, ...RUN_COMMANDS, ...SEARCH_TACTICS].filter((word) => /[_?\d]|^infix./.test(word)),
]);
const RAW_NAME = /^add(?:Decl|AndCompile)/;
// A number ends before a letter that cannot belong to it: `5sorry` is `5` and `sorry`.
const LEADING_NUMBER = /^(?:0[xX][0-9a-fA-F_]*[0-9a-f_]|0[bB][01_]+|0[oO][0-7_]+|[0-9][0-9_]*(?:[eE][0-9][0-9_]*)?)/;
const RAW_RUN = /[#+]?[\p{L}\p{N}_!?]+/gu;

// Commands and options whose name is also an ordinary word: these count in the form of a command,
// up to its `:=`, `=>` or the like. The form can go on in a line that starts with a binder or a colon,
// and after a line that ends in a colon or a comma, but not past a `-/` or `»`. ("-- by this instance" and
// then a theorem is none.)
const FORM = /(?:(?!-\/)[^`».\n]|\.(?!\s)|\n(?=[ \t]*(?:[:({[⦃"]|[\p{L}_]+[ \t]*[:({[]))|(?<=[:,][ \t]*)\n){0,300}?/.source;
const form = (words, end) => new RegExp(`(?<![\\p{L}\\p{N}_.])(?:${words})(?![\\p{L}\\p{N}_])(?=${FORM}(?:${end}))`, "gu");
const RAW_FORMS = [
  form("macro|syntax|elab|notation|infix|prefix|postfix", '=>|"[^"\\n]*"\\s*:'),
  form("instance", ":=|(?<![\\p{L}_])where(?![\\p{L}_])"),
  form("(?:builtin_)?initialize", "<-|←|register\\p{Lu}"),
  /(?<![\p{L}\p{N}_.])(?:builtin_|cbv_)?d?simproc(?:_decl)?(?=\s*(?:\[[^\]]{0,99}\]\s*)?[↓↑]?\s*[\p{L}_«][^\s(]*\s*\()/gu,
  /(?<=(?:^|[·;]|(?<![\p{L}_])by)[ \t]*)stop(?=[ \t]*(?:$|-\/|--|\/-|[;)"»]))/gmu,
  /(?<![\p{L}\p{N}_.])set_option\s+(?!warn\.sorry)([\p{L}\p{N}_.«»]+)/gu,
  /(?<![\p{L}\p{N}_.])set_option\s+warn\.sorry/gu,
  /(?<![\p{L}\p{N}_.])native(?=»?\s*:=)/gu,
];

// What follows the last digit, superscript or hexadecimal number that a lowercase letter comes
// after: the `axiom` of `x⁻¹axiom`, `1.E5axiom` and `0x1Faxiom`. One pass, so long runs stay linear.
function afterNumber(word) {
  let cut = 0;
  let digits = false; // the run of hexadecimal digits so far has a decimal one
  let ended = false; // a number can end before this character
  let at = 0;
  for (const c of word) {
    if (ended && /\p{Ll}/u.test(c)) cut = at;
    digits = /[0-9A-F]/.test(c) && (digits || /[0-9]/.test(c));
    ended = /[\p{N}\p{Lm}]/u.test(c) || (digits && /[A-F]/.test(c));
    at += c.length;
  }
  return word.slice(cut);
}

// Offsets of the source that this reading takes for text: comments, strings and characters.
function textRanges({ tokens, comments }) {
  return [...comments, ...tokens.filter((tok) => tok.t === "str" || tok.t === "char").map((tok) => [tok.s, tok.e])].sort((a, b) => a[0] - b[0]);
}

// Calls `visit` for the places of `offsets` (ascending) that lie in one of `ranges` (ascending).
function within(ranges, places, visit) {
  let k = 0;
  for (const place of places) {
    while (k < ranges.length && ranges[k][1] <= place.at) k += 1;
    if (k < ranges.length && ranges[k][0] <= place.at) visit(place);
  }
}

// Words and commands that the rules report, but that stand where this scan read no code.
function escapesInText(lexed) {
  const { source: src, tokens } = lexed;
  const ranges = textRanges(lexed);
  // Inside a «name» as well, unless the word is the whole name.
  for (const tok of tokens) if (tok.q) ranges.push([tok.s, tok.e]);
  ranges.sort((a, b) => a[0] - b[0]);
  const names = new Set(tokens.filter((tok) => tok.q).map((tok) => tok.s));
  for (const tok of tokens) if (tok.t === "id") for (let at = tok.v.indexOf("«"); at >= 0; at = tok.v.indexOf("«", at + 1)) names.add(tok.s + at);
  const places = [];
  for (const m of src.matchAll(RAW_RUN)) {
    const plain = m[0].replace(/^\+/, "");
    const bare = plain.replace(LEADING_NUMBER, "") || plain;
    const tail = afterNumber(plain);
    const word = [m[0], plain, bare, tail].find((w) => w === "+native" || RAW_WORDS.has(w) || RAW_NAME.test(w));
    if (!word || src[m.index + m[0].length] === "'") continue; // `sorry'` is a name
    const at = m.index + m[0].length - word.length;
    if (src[at - 1] === "«" && src[at + word.length] === "»" && names.has(at - 1)) continue;
    places.push({ at, word });
  }
  for (const form of RAW_FORMS) {
    for (const m of src.matchAll(form)) {
      if (m[1] === undefined || !ALLOWED_OPTIONS.test(m[1])) places.push({ at: m.index, word: m[0].replace(/\s+/g, " ") });
    }
  }
  places.sort((a, b) => a.at - b.at);
  const found = new Map(); // word -> its first place
  within(ranges, places, ({ at, word }) => found.has(word) || found.set(word, at));
  return found;
}

// Declarations that stand where this scan read no code: `visit(name, offset)`. After the name comes
// a binder, a type or a value, perhaps after further names; "by theorem T" declares nothing.
const RAW_DECLARATION = /(?<![\p{L}\p{N}_.])(?:theorem|lemma|def|abbrev|structure|inductive|coinductive|class|instance|opaque|alias)(?:\s|\/-(?:(?!-\/)[^]){0,300}-\/)+([\p{L}_«][^\s:({[⦃]*)(?=(?:\s+[\p{L}_][^\s:({[⦃]*){0,8}\s*(?:[:({[⦃|]|$))/gu;
function declarationsInText(lexed, visit) {
  const places = Array.from(lexed.source.matchAll(RAW_DECLARATION), (m) => ({ at: m.index, name: m[1].replace(/[«»]/g, "") }));
  within(textRanges(lexed), places, ({ at, name }) => visit(name, at));
}

const lineAt = (source, offset) => source.slice(0, offset).split("\n").length;

// Characters that are not drawn, in the list the gate has always used.
const HIDDEN_CHARACTER = /[\u00AD\u061C\u202A-\u202E\u2060-\u2064\u2066-\u2069\u200B-\u200F\uFEFF\u{E0000}-\u{E007F}]/gu;
// A zero-width joiner between two pictographs builds a composed emoji (👨‍💻).
const EMOJI_JOINER = /(?<=\p{Extended_Pictographic}[\uFE0F\u{1F3FB}-\u{1F3FF}]*)\u200D(?=\p{Extended_Pictographic})/gu;
// In a «name» every character counts, also the ones that the list above leaves to comments and
// strings: variation selectors, fillers, and spaces that are not the ordinary space.
const UNSEEN_IN_NAME = /[\p{Default_Ignorable_Code_Point}\p{Cf}\p{Zl}\p{Zp}\t\u2800]|[^\P{Zs} ]/u;

// Is every offset inside a comment or a string literal of this reading? `offsets` is ascending.
function allInText(lexed, offsets) {
  const text = [...lexed.comments, ...lexed.tokens.filter((tok) => tok.t === "str").map((tok) => [tok.s, tok.e])].sort((a, b) => a[0] - b[0]);
  let k = 0;
  return offsets.every((at) => {
    while (k < text.length && text[k][1] <= at) k += 1;
    return k < text.length && text[k][0] <= at;
  });
}

// Does the source hold a character that a reader cannot see? The joiner of a composed emoji is
// let through inside a comment or a string, where it changes no code. In a name it makes a second
// name that looks like the first (`«ℹℹ»` with and without a joiner), so there nothing is let
// through, and a reading in which the place is code decides.
export function hasHiddenCharacters(source) {
  const src = String(source || "");
  const joiners = new Set(Array.from(src.matchAll(EMOJI_JOINER), (m) => m.index));
  const inEmoji = [];
  for (const m of src.matchAll(HIDDEN_CHARACTER)) {
    if (m.index === 0 && m[0] === "\uFEFF") continue; // a byte order mark
    if (!joiners.has(m.index)) return true;
    inEmoji.push(m.index);
  }
  const { each } = readingsOf(src);
  if (each.some((lexed) => lexed.tokens.some((tok) => tok.q && UNSEEN_IN_NAME.test(tok.v)))) return true;
  return inEmoji.length > 0 && !each.every((lexed) => allInText(lexed, inEmoji));
}

function scanTokens(lexed) {
  const parsed = parse(lexed);
  const { tokens, attributes, inside, starts, decls } = parsed;
  const findings = [];
  const seen = new Set();
  const facts = { sorry: false, native: false, customAxiom: false, disallowed: [] };
  const add = (rule_id, severity, message) => {
    if (seen.has(rule_id + message)) return;
    seen.add(rule_id + message);
    findings.push({ rule_id, severity, message });
  };
  const disallow = (name) => {
    if (!facts.disallowed.includes(name)) facts.disallowed.push(name);
  };
  const foundSorry = (what) => {
    facts.sorry = true;
    disallow("sorryAx");
    add("PG-LEAN-001", "error", `Contains forbidden escape token (\`${what}\`), introducing unsound \`sorryAx\`.`);
  };
  const foundNative = (what) => {
    facts.native = true;
    disallow("Lean.ofReduceBool");
    add("PG-LEAN-002", "error", `Uses \`${what}\`, which trusts compiled code instead of kernel reduction (\`Lean.ofReduceBool\`, or a per-theorem \`_native\` axiom in newer Lean).`);
  };
  const options = new Map();
  const bindsStop = tokens.some((t, j) => isKeyword(t, "stop") && [":", ":=", ","].some((v) => isSym(tokens[j + 1], v)));
  // #eval can reach the environment once anything beyond Init and Std is imported.
  const evalHasEffects = importsOf(tokens).some((m) => !/^(?:Init|Std)(?:\.|$)/.test(m)) ||
    tokens.some((t) => t.t === "id" && t.n.split(".").some((part) => META_NAMES.test(part)));
  const printsItself = decls.some((d) => d.kind === "instance" && d.body.slice(0, d.statement.length).some((t) => isIdent(t) && PRINTING_CLASSES.test(last(t.n))));

  // `native` as a configuration field: `+native`, `native := …` or `{ native }`.
  let braces = 0;
  let decideSeen = false;
  const checkNative = (tok, k) => {
    const next = tokens[k + 1];
    if (isSym(tokens[k - 1], "+") && !tok.sp) {
      if (decideSeen || tok.q) foundNative("decide +native");
      else add("PG-LEAN-REVIEW-002", "review", "Uses a `+native` option; check that it does not run compiled code instead of the kernel.");
    } else if (isSym(next, ":=")) {
      // `native := false || true` is not off.
      const after = tokens[k + 3];
      const off = isKeyword(tokens[k + 2], "false") && (!after || [")", "}", ","].some((v) => isSym(after, v)) || (after.nl && isIdent(after)));
      if (!off) foundNative("native := true");
    } else if (braces > 0 && !isSym(next, ":") && !isFieldName(tokens, k)) {
      if (decideSeen) foundNative("{ native }");
      else add("PG-LEAN-REVIEW-002", "review", "Uses `native` inside braces; if this is a `decide` configuration, it turns on compiled code.");
    }
  };

  tokens.forEach((tok, k) => {
    const prev = tokens[k - 1];
    const next = tokens[k + 1];
    if (starts.has(k)) {
      decideSeen = false;
      braces = 0;
    }
    if (isSym(tok, "{")) braces += 1;
    else if (isSym(tok, "}")) braces -= 1;
    if (tok.t !== "id" && tok.t !== "name") return;
    const name = last(tok.n);

    // Constants are caught however they are written: qualified, «quoted», or as a `name literal.
    if (SORRY_CONSTANTS.has(name)) foundSorry(name);
    if (NATIVE_CONSTANTS.has(name)) foundNative(name);
    if (UNSAFE_CONSTANTS.has(name)) add("PG-LEAN-006", "error", `Uses \`${name}\`, which bypasses the type checker.`);
    if (/^add(?:Decl|AndCompile)/.test(name)) add("PG-LEAN-004", "error", `References \`${name}\`, which adds declarations to the environment directly.`);
    if (name === "skipKernelTC") {
      const off = isKeyword(prev, "set_option") && isKeyword(next, "false");
      if (!off) add("PG-LEAN-003", "error", "Attempts to disable kernel type-checking (`debug.skipKernelTC`).");
    }
    if (SORRY_OPTIONS.has(name)) foundSorry(`debug.${name}`);
    if (name === "implemented_by") add("PG-LEAN-006", "error", "Uses `implemented_by`, which replaces a definition with unverified compiled code.");
    if (tok.t === "id" && name === "extern" && (inside[k] || !tok.q)) add("PG-LEAN-006", "error", "Uses `extern`, which replaces a definition with unverified foreign code.");
    if (tok.n.split(".").some((part) => LOOKALIKE.test(part) && /[A-Za-z]/.test(part))) {
      add("PG-LEAN-REVIEW-014", "review", `Identifier \`${tok.n}\` mixes Latin letters with look-alike letters from another alphabet.`);
    }
    if (name === "DecideConfig") add("PG-LEAN-REVIEW-002", "review", "Builds a `DecideConfig` value; check that it does not turn on `native`.");
    if (name.startsWith("interpolatedStr")) add("PG-LEAN-REVIEW-016", "review", "Mentions `interpolatedStr`: syntax built with it decides which strings hold code, so this scan may read strings differently from Lean.");
    if (tok.t === "id" && tok.n === "native") checkNative(tok, k);
    if (tok.t === "name" || tok.q) {
      if (tok.t === "name" && ["sorry", "admit"].includes(name)) foundSorry(`\`${name}`);
      return;
    }

    // A token that starts at a symbol can end inside the name after it: with `~m` of Std opened,
    // `x ~msorry` is `x ~m sorry`. Which tokens exist is not known here, so the name is pointed out.
    const glued = prev !== undefined && prev.t === "sym" && !tok.sp && !OPENERS.has(prev.v) && GLUED_ESCAPE.exec(tok.v);
    if (glued) {
      add("PG-LEAN-REVIEW-018", "review", `The name \`${tok.v}\` comes directly after \`${prev.v}\`. If a token of an opened library or of this file ends inside it (as \`~m\` of Std does), Lean reads \`${glued[1]}\` there.`);
    }

    // Keywords: only bare tokens count, so `sorry_free`, `Foo.sorry` and «sorry» are ordinary
    // names. `(x).sorry` is a field, but `.sorry` after a space or line break is a tactic.
    const field = isFieldName(tokens, k);
    if ((tok.v === "sorry" || tok.v === "admit") && !field) foundSorry(tok.v);
    if (NATIVE_TACTICS.has(tok.v)) foundNative(tok.v);
    if (tok.v === "decide") {
      decideSeen = true;
      const config = isSym(next, "(") && isKeyword(tokens[k + 2], "config") && isSym(tokens[k + 3], ":=");
      const updated = config && isSym(tokens[k + 4], "{") && tokens.slice(k + 5, closeOf(tokens, k + 4)).some((t) => isKeyword(t, "with"));
      if (config && (updated || !isSym(tokens[k + 4], "{"))) add("PG-LEAN-REVIEW-002", "review", "`decide` is given a configuration by name; check that it does not turn on `native`.");
    }
    if (tok.v === "axiom") {
      facts.customAxiom = true;
      disallow("<custom_axiom>");
      add("PG-LEAN-005", "error", `Declares a custom \`axiom\`${isIdent(next) ? ` (\`${next.n}\`)` : ""} instead of proving from Lean 4 kernel axioms.`);
    }
    // Inside an attribute it is the priority of an `aesop` rule, not a declaration modifier.
    if (tok.v === "unsafe" && !inside[k]) add("PG-LEAN-006", "error", "Contains an `unsafe` declaration or term.");
    if (tok.v === "partial") add("PG-LEAN-WARN-006", "warning", "Contains a `partial` definition: sound, but the kernel cannot unfold it.");
    if (tok.v === "stop") {
      const tacticStart = tok.nl || isKeyword(prev, "by") || ["·", ";", "<;>"].some((s) => isSym(prev, s));
      const applied = next && !next.nl && next.t === "sym" && !["·", ";", "<;>", ")"].includes(next.v);
      if (tacticStart && !applied && !bindsStop) foundSorry("stop");
      else if (!field) add("PG-LEAN-REVIEW-013", "review", "Uses the name `stop`; as a tactic it abandons the proof with `sorry`.");
    }
    if (SEARCH_TACTICS.has(tok.v)) add("PG-LEAN-REVIEW-013", "review", `Uses the search tactic \`${tok.v}\`, which can close the goal with \`sorry\`.`);

    if (RUN_COMMANDS.has(tok.v) || (SIMPROC_COMMAND.test(tok.v) && !field)) add("PG-LEAN-REVIEW-002", "review", `Runs custom code at check time (\`${tok.v}\`): it can add axioms or change the environment without any of the usual keywords.`);
    if (tok.v === "set_option") {
      let value = tokens[k + 2];
      if (isIdent(next)) {
        if (isSym(value, "-")) value = tokens[k + 3];
        options.set(next.n, value ? value.v : "");
        if (/^(?:relaxedA|a)utoImplicit$/.test(next.n) && isKeyword(value, "true")) {
          add("PG-LEAN-REVIEW-003", "review", `\`set_option ${next.n} true\` turns a misspelled name in a statement into a new variable instead of an error.`);
        }
        const sorryWarning = next.n === "warn.sorry";
        if (sorryWarning || (!ALLOWED_OPTIONS.test(next.n) && !SORRY_OPTIONS.has(last(next.n)) && last(next.n) !== "skipKernelTC")) {
          add("PG-LEAN-REVIEW-003", "review", sorryWarning ? "`set_option warn.sorry` hides the compiler's warning about `sorry`." : `\`set_option ${next.n}\` is not on the short list of options known to be harmless.`);
        }
      }
    }
    if (tok.v === "import" && starts.has(k)) {
      let j = k + 1;
      while (isKeyword(tokens[j], "all") || isKeyword(tokens[j], "runtime")) j += 1;
      const module = isIdent(tokens[j]) ? tokens[j].n : "?";
      if (!ALLOWED_IMPORTS.test(module)) {
        add("PG-LEAN-REVIEW-005", "review", `\`import ${module}\`: this scan cannot see that module. Confirm that it exists, is the official version, and contains no \`sorry\` or \`axiom\`.`);
      }
    }
    if (tok.v === "prelude" && k === 0) add("PG-LEAN-REVIEW-005", "review", "`prelude` drops Lean's standard library, so every familiar name may be redefined.");
    if (tok.v === "renaming") add("PG-LEAN-REVIEW-006", "review", "`open … renaming` gives a declaration a different name; check which one the statement uses.");
    if (tok.v === "private" && isKeyword(prev, "open")) add("PG-LEAN-REVIEW-002", "review", "`open private` reaches into another module's internals.");
    if (tok.v === "#exit") add("PG-LEAN-REVIEW-011", "review", "`#exit` stops the file: Lean never checks anything after it.");
    if (tok.v === "#guard_msgs") add("PG-LEAN-REVIEW-011", "review", "`#guard_msgs` can hide errors, including a proof that failed.");
    if (tok.v === "#eval" || tok.v === "#eval!") {
      const meta = tokens.slice(k + 1, parsed.endOf(k)).some((t) => t.t === "id" && first(t.n) === "Lean");
      if (tok.v === "#eval!" || evalHasEffects || meta) add("PG-LEAN-REVIEW-010", "review", `\`${tok.v}\` in a snippet with imports, IO or metaprogramming: it runs code on the machine that checks the proof, and that code can add an axiom.`);
      if (printsItself) add("PG-LEAN-REVIEW-010", "review", "`#eval` together with an own printing instance: the output can be made to look like a `#print axioms` report.");
    }
  });

  for (const a of attributes) {
    if (a.erase ? last(a.name) === "instance" : REVIEW_ATTRIBUTES.test(a.name) && !isClassicalDecidable(parsed, a)) {
      add("PG-LEAN-REVIEW-009", "review", `Attribute \`${a.erase ? "-" : ""}${a.name}\` can change how code is parsed, compiled or resolved.`);
    }
  }
  checkSyntaxCommands(parsed, add);
  checkInstances(parsed, add);
  checkHypotheses(parsed, add);
  checkDefinitions(parsed, add);
  checkMembers(parsed, add);
  for (const p of parsed.problems) {
    add("PG-LEAN-REVIEW-012", "review", `Could not read the source reliably (${p.kind} near line ${parsed.source.slice(0, p.at).split("\n").length}); part of it may be unscanned.`);
  }

  const theorems = decls.filter((d) => THEOREMS.has(d.kind)).map((d) => d.name);
  const local = decls.filter((d) => DEFINITIONS.has(d.kind)).map((d) => d.name);
  const printsAxioms = tokens.some((tok, k) => isKeyword(tok, "#print") && isKeyword(tokens[k + 1], "axioms"));
  if (options.get("maxHeartbeats") === "0") add("PG-LEAN-WARN-001", "warning", "Uses `set_option maxHeartbeats 0` (disables proof timeout bound).");
  if (theorems.length && !printsAxioms) add("PG-LEAN-WARN-002", "warning", "No `#print axioms` check found in snippet; add it for full kernel axiom audit.");
  if (options.get("autoImplicit") !== "false") add("PG-LEAN-WARN-003", "warning", "Recommend adding `set_option autoImplicit false` to prevent accidental free variables.");
  if (theorems.length && local.length) add("PG-LEAN-WARN-004", "warning", `The snippet defines its own \`${local.slice(0, 5).join("`, `")}\`${local.length > 5 ? " and others" : ""}. A theorem about them is only as meaningful as those definitions.`);
  if (theorems.length && parsed.variables.length) add("PG-LEAN-WARN-007", "warning", "`variable` declarations can add hypotheses that are not visible in the theorem line; read them together.");
  return { findings, facts, theorems };
}
