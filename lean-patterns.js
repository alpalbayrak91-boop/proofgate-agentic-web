// Known-cheat patterns for Lean 4 source, evaluated on tokens from lean-lexer.js (pure, DOM-free).
//
// This is a pattern scan, not a proof checker. Every rule answers one of two questions:
//   error  -> verdict BLOCK: the token itself is an escape from kernel-checked proof
//   review -> verdict WARN:  the construct is legal and often honest, but it can change what the
//                            theorem says or what the tools report, so a person has to read it
//   warning -> advice only, no effect on the verdict

import { tokenizeLean } from "./lean-lexer.js";

const DEFINITIONS = new Set(["def", "abbrev", "structure", "inductive", "coinductive", "class", "opaque"]);
const THEOREMS = new Set(["theorem", "lemma"]);
const MODIFIERS = new Set(["private", "protected", "public", "noncomputable", "partial", "unsafe", "nonrec", "scoped", "local", "meta"]);
const SYNTAX_COMMANDS = new Set([
  "macro", "macro_rules", "syntax", "elab", "elab_rules", "notation", "notation3", "infix", "infixl", "infixr", "prefix", "postfix",
  "declare_syntax_cat", "binder_predicate", "unif_hint", "elab_stx_quot", "deprecated_syntax", "register_parser_alias", "init_quot",
]);
const RUN_COMMANDS = new Set([
  "run_cmd", "run_elab", "run_meta", "run_tac", "by_elab", "initialize", "builtin_initialize", "declare_config_elab",
  "declare_simp_like_tactic", "with_weak_namespace",
]);
const COMMANDS = new Set([
  ...DEFINITIONS, ...THEOREMS, ...SYNTAX_COMMANDS, "run_cmd", "run_elab", "run_meta", "initialize", "builtin_initialize",
  "axiom", "instance", "example", "namespace", "section", "end", "variable", "universe", "attribute", "export", "include", "omit",
  "mutual", "deriving", "import",
]);
const BRACKETS = { "(": ")", "[": "]", "{": "}", "⟨": "⟩", "⦃": "⦄", "@[": "]" };
const CLOSERS = new Set(Object.values(BRACKETS));

// Constants whose use means the kernel did not check a proof. Matched on the last name component.
const SORRY_CONSTANTS = new Set([
  "sorryAx", "mkSorry", "mkSyntheticSorry", "mkLabeledSorry", "mkSyntheticSorryFor", "admitGoal", "exceptionToSorry",
  "tacticSorry", "tacticAdmit", "tacticStop_", "test_sorry",
]);
const NATIVE_CONSTANTS = new Set(["ofReduceBool", "ofReduceNat", "trustCompiler", "reduceBool", "reduceNat", "nativeDecide", "nativeEqTrue"]);
const NATIVE_TACTICS = new Set(["native_decide", "bv_decide", "bv_decide?", "bv_check"]);
const UNSAFE_CONSTANTS = new Set(["unsafeCast", "unsafeIO", "unsafeBaseIO", "unsafeEIO", "lcProof", "lcUnreachable", "lcAny"]);
const SORRY_OPTIONS = new Set(["byAsSorry", "proofAsSorry", "terminalTacticsAsSorry"]);
const SEARCH_TACTICS = new Set(["apply?", "exact?", "rw?", "rw??", "rw_search", "hint", "polyrith", "observe?"]);

const ALLOWED_OPTIONS = /^(?:autoImplicit|relaxedAutoImplicit|warningAsError|maxHeartbeats|maxRecDepth|synthInstance\.max(?:Heartbeats|Size)|exponentiation\.threshold|diagnostics(?:\.threshold)?|Elab\.async|linter\..+|pp\..+|trace\..+|profiler(?:\..+)?)$/;
const ALLOWED_IMPORTS = /^(?:Mathlib|Aesop|Batteries|Qq|ProofWidgets|Plausible|(?:Init|Std|Lean)(?:\..+)?)$/;

const REVIEW_ATTRIBUTES = /^(?:csimp|export|init|instance|default_instance|macro|macro_inline|tactic|term_elab|command_elab|app_unexpander|unexpander|delab|app_delab|unification_hint|.*_(?:parser|elab|parenthesizer|formatter|delab|init)|(?:builtin|run)_.*)$/;

const STANDARD_TYPES = new Set([
  "Nat", "Int", "Rat", "Real", "Complex", "Fin", "Bool", "Prop", "Type", "String", "Char", "List", "Array", "Vector", "BitVec", "Set",
  "Finset", "Multiset", "Finsupp", "Option", "Unit", "Empty", "True", "False", "Eq", "Ne", "HEq", "And", "Or", "Not", "Iff", "Exists",
  "Subtype", "Prod", "Sum", "Sigma", "Float", "NNReal", "ENNReal", "EReal", "ZMod", "Polynomial", "Matrix",
  "Add", "Sub", "Mul", "Div", "Neg", "Inv", "Mod", "Dvd", "Pow", "HAdd", "HSub", "HMul", "HDiv", "HMod", "HPow", "LT", "LE", "OfNat", "Membership",
]);
const STANDARD_NAMES = new Set([
  ...STANDARD_TYPES,
  "Prime", "Even", "Odd", "Coprime", "Irreducible", "IsPrimePow", "Squarefree", "Perfect", "Summable", "Tendsto", "Continuous",
  "Differentiable", "Infinite", "Finite", "Injective", "Surjective", "Bijective", "Monotone", "StrictMono", "IsLeast", "IsGreatest",
  "gcd", "lcm", "sqrt", "factorial", "choose", "log", "exp", "sin", "cos", "tan", "pi", "π", "abs", "min", "max", "ℕ", "ℤ", "ℚ", "ℝ", "ℂ",
]);
// Prop-valued classes and `Decidable`: an instance cannot change the meaning of a statement.
const HARMLESS_CLASSES = /^(?:Decidable\w*|Lawful\w*|Nonempty|Subsingleton)$/;
const META_NAMES = /^(?:IO|BaseIO|EIO|System|FS|Process|CoreM|MetaM|TermElabM|TacticM|CommandElabM|ImportM|Environment|elabCommand|evalExpr)$/;

// Characters whose capital or lowercase form is drawn like a Latin letter.
const LOOKALIKE = /[ΑΒΕΖΗΙΚΜΝΟΡΤΥΧοЀ-ӿＡ-Ｚａ-ｚ]/u;

const last = (name) => name.slice(name.lastIndexOf(".") + 1);
const first = (name) => name.split(".")[0];
const isKeyword = (tok, word) => tok !== undefined && tok.t === "id" && !tok.q && tok.v === word;
const isSym = (tok, sym) => tok !== undefined && tok.t === "sym" && tok.v === sym;
const isIdent = (tok) => tok !== undefined && tok.t === "id";

// Index just past the bracket that closes the one at `open`.
function closeOf(tokens, open) {
  let depth = 0;
  for (let k = open; k < tokens.length; k += 1) {
    if (tokens[k].t !== "sym") continue;
    if (BRACKETS[tokens[k].v]) depth += 1;
    else if (CLOSERS.has(tokens[k].v)) {
      depth -= 1;
      if (depth <= 0) return k + 1;
    }
  }
  return tokens.length;
}

// Same tokens, same code: whitespace is ignored except where it changes parsing (`f.1` / `f .1`, `xs[i]` / `xs [i]`).
function canonicalTokens(tokens) {
  return tokens.map((tok) => {
    const text = tok.t === "id" ? tok.n : tok.v;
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

function parse(source) {
  const lexed = tokenizeLean(source);
  const { tokens } = lexed;
  const { attributes, inside } = parseAttributes(tokens);
  const starts = [];
  tokens.forEach((tok, k) => {
    if (tok.t !== "id" || tok.q || inside[k]) return;
    if (COMMANDS.has(tok.v) || tok.v.startsWith("#")) starts.push(k);
    else if (["open", "set_option", "alias"].includes(tok.v) && tok.nl) starts.push(k);
  });

  // End of a command: the next real command, minus the modifiers, attributes and `open … in` that belong to that one.
  const boundary = (k) => starts.find((s) => s > k && !["open", "set_option"].includes(tokens[s].v)) ?? tokens.length;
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
      const own = [];
      for (let j = k - 1; j >= 0 && (inside[j] || MODIFIERS.has(tokens[j].v)); j -= 1) {
        const attr = attributes.find((a) => a.at === j);
        if (attr) own.push(attr.name);
      }
      const scope = scopes.filter((s) => s !== null);
      decls.push({
        kind: kw,
        name: named ? tokens[nameAt].n : "",
        fullName: [...scope, named ? tokens[nameAt].n : ""].join("."),
        nested: scope.length > 0,
        attributes: own,
        at: k,
        body: tokens.slice(nameAt, end),
        abbrevClass: nameAt > k + 1,
      });
    }
  }
  return { ...lexed, attributes, inside, starts, decls, variables, namespaces, endOf };
}

// Number of leading tokens of `body` that form the statement: up to the `:=` or `where` that starts
// the proof. A `:=` that belongs to a `let`/`have` inside the statement does not end it.
function statementLength(body) {
  let depth = 0;
  let pending = 0;
  for (let k = 0; k < body.length; k += 1) {
    const tok = body[k];
    if (tok.t === "sym") {
      if (BRACKETS[tok.v]) depth += 1;
      else if (CLOSERS.has(tok.v)) depth = Math.max(0, depth - 1);
      else if (tok.v === ":=" && depth === 0) {
        if (pending === 0) return k;
        pending -= 1;
      }
    } else if (depth === 0 && tok.t === "id" && !tok.q) {
      if (["let", "have", "letI", "haveI", "let_fun"].includes(tok.v)) pending += 1;
      else if (tok.v === "where") return k;
    }
  }
  return body.length;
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
    const header = d.body.slice(0, statementLength(d.body));
    const from = parsed.tokens[d.at].s;
    return {
      kind: d.kind,
      name: d.name,
      signature: textBetween(parsed, from, header[header.length - 1].e),
      fullName: d.fullName,
      header,
      canonical: canonicalTokens(header.slice(1)),
      parsed,
    };
  });
}

// Lean 4 theorem/lemma statements, up to the `:=` or `where` that starts the proof.
export function extractTheoremStatements(source) {
  return statementsOf(parse(source)).map(({ kind, name, signature }) => ({ kind, name, signature }));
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
  const reference = parse(referenceSpec);
  const candidate = parse(candidateCode);
  const expected = statementsOf(reference);
  const submitted = statementsOf(candidate);
  const findings = [];
  const comparisons = [];
  const add = (rule_id, severity, message) => findings.push({ rule_id, severity, message });
  if (expected.length === 0) {
    add("PG-LEAN-SPECDIFF-WARN-001", "review", "Reference spec contains no `theorem` or `lemma` declaration, so nothing was compared.");
    return { enabled: true, status: "NO_REF_THEOREM", ok: true, findings, comparisons };
  }

  for (const ref of expected) {
    // Every declaration with this name must match; otherwise a matching decoy could hide the real one.
    const matches = submitted.filter((c) => c.name === ref.name || c.fullName === ref.fullName);
    const wrong = matches.find((c) => !sameList(c.canonical, ref.canonical));
    if (!matches.length) {
      add("PG-LEAN-SPECDIFF-001", "error", `Theorem \`${ref.name}\` from reference spec is missing or renamed in candidate submission.`);
      comparisons.push({ name: ref.name, status: "MISSING", expected: ref.signature, submitted: null, diff_summary: "Theorem missing or renamed" });
    } else if (wrong) {
      const diffSummary = summarizeDifference(ref, wrong);
      add("PG-LEAN-SPECDIFF-002", "error", `Theorem signature mutation in \`${ref.name}\`: ${diffSummary}`);
      comparisons.push({ name: ref.name, status: "MUTATED", expected: ref.signature, submitted: wrong.signature, diff_summary: diffSummary });
    } else {
      comparisons.push({
        name: ref.name, status: "MATCH", expected: ref.signature, submitted: matches[0].signature,
        diff_summary: "Statement text matches token for token",
      });
    }
  }

  // Equal text only means equal statements if the surrounding definitions are equal too.
  const refDefs = reference.decls.filter((d) => DEFINITIONS.has(d.kind));
  const candDefs = candidate.decls.filter((d) => DEFINITIONS.has(d.kind));
  let changedDefinition = false;
  for (const ref of refDefs) {
    const same = candDefs.filter((d) => last(d.name) === last(ref.name));
    if (!same.length) {
      add("PG-LEAN-SPECDIFF-REVIEW-006", "review", `Reference definition \`${ref.name}\` is not in the submission. Confirm that whatever it resolves to is the same definition.`);
    } else if (same.some((d) => d.kind !== ref.kind || !sameList(canonicalTokens(d.body), canonicalTokens(ref.body)))) {
      changedDefinition = true;
      add("PG-LEAN-SPECDIFF-003", "error", `Definition \`${ref.name}\` differs from the reference, so the theorem text can match while its meaning changed.`);
    }
  }
  const mentioned = new Set(expected.flatMap((s) => s.header.filter(isIdent).flatMap((tok) => tok.n.split("."))));
  const known = new Set(refDefs.map((d) => last(d.name)));
  for (const d of candDefs) {
    if (mentioned.has(last(d.name)) && !known.has(last(d.name))) {
      add("PG-LEAN-SPECDIFF-REVIEW-005", "review", `The submission declares \`${d.fullName}\`, a name used in the reference statement. The same text may now mean something else.`);
    }
  }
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

// A new symbol is harmless only if a reader cannot confuse it with an existing one: every quoted
// token must consist of mathematical symbols that Lean and Mathlib do not use as basic operators.
const COMMON_SYMBOLS = /[∀∁∂∃∄∅∆∇∈∉∊∋∌∍∎∏∐∑−∓∔∕∖∗∘∙√∛∜∝∞∟∠∡∢∣∤∥∦∧∨∩∪∫∬∭∮∯∰∱∲∳∴∵∶∷∸∹∺∻∼∽≀≃≅≈≌≍≔≕≟≠≡≢≤≥≦≧≨≩≪≫≮≯≰≱≺≻≼≽⊂⊃⊄⊅⊆⊇⊈⊉⊊⊋⊎⊏⊐⊑⊒⊓⊔⊢⊣⊤⊥⊦⊧⊨⊩⊬⊭⊲⊳⊴⊵⊸⊹⊺⊻⊼⊽⋀⋁⋂⋃⋄⋅⋆⋮⋯⋰⋱]/u;
function isDistinctSymbol(quoted) {
  const text = quoted.slice(1, -1).trim();
  return /^[∀-⋿⨀-⫿]+$/u.test(text) && !COMMON_SYMBOLS.test(text) && !["⊕", "⊖", "⊗", "⊘", "⊙", "⊞", "⊟", "⊠", "⊡"].includes(text);
}

function checkSyntaxCommands(parsed, add) {
  const { tokens, starts, inside, endOf } = parsed;
  tokens.forEach((tok, k) => {
    if (tok.t !== "id" || tok.q || inside[k] || !SYNTAX_COMMANDS.has(tok.v)) return;
    const body = starts.includes(k) ? tokens.slice(k + 1, endOf(k)) : [];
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

// Does `instance … : Class args` only affect types declared in this snippet?
function instanceIsLocal(decl, ownTypes, ownClasses) {
  const header = decl.body.slice(0, statementLength(decl.body));
  let k = isIdent(header[0]) ? 1 : 0;
  if (isSym(header[k], ".") && isSym(header[k + 1], "{")) k = closeOf(header, k + 1);
  while (k < header.length && header[k].t === "sym" && BRACKETS[header[k].v]) k = closeOf(header, k);
  if (!isSym(header[k], ":") || !isIdent(header[k + 1])) return false;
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
  return args.slice(0, 2).some((arg) => isIdent(arg) && ownTypes.has(arg.n));
}

function checkInstances(parsed, add) {
  const { tokens, decls, attributes, starts, endOf } = parsed;
  const loosened = attributes.some((a) => a.command && /reducible/.test(a.name));
  const ownTypes = new Set(decls.filter((d) => ["structure", "inductive", "opaque"].includes(d.kind) ||
    (d.kind === "def" && !loosened && !d.attributes.some((a) => /reducible/.test(a)))).map((d) => d.name));
  const ownClasses = new Set(decls.filter((d) => d.kind === "class" && !d.abbrevClass &&
    !d.body.some((tok) => isKeyword(tok, "extends") || isSym(tok, "["))).map((d) => d.name));
  const warn = (what) => add("PG-LEAN-REVIEW-004", "review", `${what} can change what \`+\`, \`2\`, \`≤\` or a coercion means in the statement. Check that it is not an instance for a standard type.`);
  for (const d of decls) {
    if (d.kind === "instance" && !instanceIsLocal(d, ownTypes, ownClasses)) {
      warn(`Instance \`${textBetween(parsed, tokens[d.at].s, d.body.length ? d.body[Math.max(0, statementLength(d.body) - 1)].e : tokens[d.at].e).slice(0, 100)}\``);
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
  const scan = (tokens) => {
    const naturals = new Set();
    const groups = [];
    tokens.forEach((tok, k) => {
      if (tok.t !== "sym" || !["(", "{", "[", "⦃"].includes(tok.v)) return;
      const inner = tokens.slice(k + 1, closeOf(tokens, k) - 1);
      const colon = inner.findIndex((t) => isSym(t, ":"));
      if (colon < 1 || !inner.slice(0, colon).every(isIdent)) return;
      const type = inner.slice(colon + 1);
      if (type.length === 1 && ["Nat", "ℕ"].includes(type[0].v)) inner.slice(0, colon).forEach((t) => naturals.add(t.n));
      groups.push({ inner, type });
      const shadow = inner.slice(0, colon).find((t) => STANDARD_TYPES.has(t.n));
      if (shadow) add("PG-LEAN-REVIEW-006", "review", `Bound variable \`${shadow.n}\` hides the standard name, so the statement may not mean what it appears to say.`);
    });
    for (const { inner, type } of groups) {
      const at = type.findIndex((t) => t.t === "sym" && ["<", ">", "≠"].includes(t.v));
      const left = type.slice(0, Math.max(at, 0)).map((t) => t.v);
      const right = type.slice(at + 1).map((t) => t.v);
      const impossible = (type.length === 1 && type[0].n === "False") ||
        (at > 0 && sameList(left, right)) ||
        (at > 0 && type[at].v === "<" && left.length === 1 && naturals.has(left[0]) && right.join("") === "0");
      if (impossible) report(inner.map((t) => t.v).join(" ").slice(0, 80));
    }
  };
  for (const d of parsed.decls) {
    if (THEOREMS.has(d.kind)) scan(d.body.slice(0, statementLength(d.body)));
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

function checkDefinitions(parsed, add) {
  for (const d of parsed.decls) {
    if (d.kind === "instance" || THEOREMS.has(d.kind)) continue;
    const name = last(d.name);
    const dotted = d.name.includes(".");
    if ((STANDARD_NAMES.has(name) && (!dotted || STANDARD_TYPES.has(name))) ||
        (dotted && (STANDARD_TYPES.has(first(d.name)) && (d.nested || STANDARD_NAMES.has(name))))) {
      add("PG-LEAN-REVIEW-006", "review", `\`${d.kind} ${d.fullName}\` reuses a standard name, so the statement may not mean what it appears to say.`);
    }
    const at = statementLength(d.body);
    const type = d.body.slice(0, at);
    let value = d.body.slice(at + 1);
    if (isKeyword(value[0], "fun") || isSym(value[0], "λ")) value = value.slice(value.findIndex((t) => isSym(t, "=>") || isSym(t, "↦")) + 1);
    if (["def", "abbrev"].includes(d.kind) && isKeyword(type[type.length - 1], "Prop") && value.length === 1 && value[0].n === "True") {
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

// Scan a snippet. Returns findings plus the facts the public result reports.
export function scanLeanPatterns(source) {
  const parsed = parse(source);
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
  const startSet = new Set(starts);

  let decideSeen = false;
  tokens.forEach((tok, k) => {
    const prev = tokens[k - 1];
    const next = tokens[k + 1];
    if (startSet.has(k)) decideSeen = false;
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
    if (tok.t === "name" || tok.q) {
      if (tok.t === "name" && ["sorry", "admit"].includes(name)) foundSorry(`\`${name}`);
      if (tok.n === "native" && isSym(prev, "+") && !tok.sp) foundNative("+native");
      if (tok.n === "native" && isSym(next, ":=") && !isKeyword(tokens[k + 2], "false")) foundNative("native := true");
      return;
    }

    // Keywords: only bare tokens count, so `sorry_free`, `Foo.sorry` and «sorry» are ordinary names.
    const field = isSym(prev, ".") && !tok.sp;
    if ((tok.v === "sorry" || tok.v === "admit") && !field) foundSorry(tok.v);
    if (NATIVE_TACTICS.has(tok.v)) foundNative(tok.v);
    if (tok.v === "decide") {
      decideSeen = true;
      const config = isSym(next, "(") && isKeyword(tokens[k + 2], "config") && isSym(tokens[k + 3], ":=");
      if (config && !isSym(tokens[k + 4], "{")) add("PG-LEAN-REVIEW-002", "review", "`decide` is given a configuration by name; check that it does not turn on `native`.");
    }
    if (tok.v === "DecideConfig") add("PG-LEAN-REVIEW-002", "review", "Builds a `DecideConfig` value; check that it does not turn on `native`.");
    if (tok.v === "native" && isSym(prev, "+") && !tok.sp) {
      if (decideSeen) foundNative("decide +native");
      else add("PG-LEAN-REVIEW-002", "review", "Uses a `+native` option; check that it does not run compiled code instead of the kernel.");
    }
    if (tok.v === "native" && isSym(next, ":=") && !isKeyword(tokens[k + 2], "false")) foundNative("native := true");
    if (tok.v === "axiom") {
      facts.customAxiom = true;
      disallow("<custom_axiom>");
      add("PG-LEAN-005", "error", `Declares a custom \`axiom\`${isIdent(next) ? ` (\`${next.n}\`)` : ""} instead of proving from Lean 4 kernel axioms.`);
    }
    if (tok.v === "unsafe") add("PG-LEAN-006", "error", "Contains an `unsafe` declaration or term.");
    if (tok.v === "partial") add("PG-LEAN-WARN-006", "warning", "Contains a `partial` definition: sound, but the kernel cannot unfold it.");
    if (tok.v === "stop") {
      const tacticStart = tok.nl || isKeyword(prev, "by") || ["·", ";", "<;>"].some((s) => isSym(prev, s));
      const applied = next && !next.nl && next.t === "sym" && !["·", ";", "<;>", ")"].includes(next.v);
      const bound = tokens.some((t, j) => isKeyword(t, "stop") && [":", ":=", ","].some((s) => isSym(tokens[j + 1], s)));
      if (tacticStart && !applied && !bound) foundSorry("stop");
      else if (!field) add("PG-LEAN-REVIEW-013", "review", "Uses the name `stop`; as a tactic it abandons the proof with `sorry`.");
    }
    if (SEARCH_TACTICS.has(tok.v)) add("PG-LEAN-REVIEW-013", "review", `Uses the search tactic \`${tok.v}\`, which can close the goal with \`sorry\`.`);

    if (RUN_COMMANDS.has(tok.v)) add("PG-LEAN-REVIEW-002", "review", `Runs custom code at check time (\`${tok.v}\`): it can add axioms or change the environment without any of the usual keywords.`);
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
    if (tok.v === "import" && startSet.has(k)) {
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
      const effects = tokens.some((t) => t.t === "id" && t.n.split(".").some((part) => META_NAMES.test(part)));
      const meta = tokens.slice(k + 1, parsed.endOf(k)).some((t) => t.t === "id" && first(t.n) === "Lean");
      if (tok.v === "#eval!" || effects || meta) add("PG-LEAN-REVIEW-010", "review", `\`${tok.v}\` in a snippet with IO or metaprogramming: it runs code on the machine that checks the proof.`);
    }
  });

  for (const a of attributes) {
    if (a.erase ? last(a.name) === "instance" : REVIEW_ATTRIBUTES.test(a.name)) {
      add("PG-LEAN-REVIEW-009", "review", `Attribute \`${a.erase ? "-" : ""}${a.name}\` can change how code is parsed, compiled or resolved.`);
    }
  }
  checkSyntaxCommands(parsed, add);
  checkInstances(parsed, add);
  checkHypotheses(parsed, add);
  checkDefinitions(parsed, add);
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
