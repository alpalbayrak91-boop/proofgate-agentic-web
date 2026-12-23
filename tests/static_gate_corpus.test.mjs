// Every sample in tests/corpus must be reported at the level recorded in its manifest.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import { verifyLeanSnippetStatic } from "../verifier-core.js";
import { isFieldName, tokenizeLean } from "../lean-lexer.js";
import { registerActions as registerSiteActions } from "../site-actions.js";
import { registerActions as registerBridgeActions } from "../bridge/bridge-actions.js";

const read = (file) => fs.readFileSync(new URL(`./corpus/${file}`, import.meta.url), "utf8");
const { samples } = JSON.parse(read("manifest.json"));
const scan = (sample, reference = sample.reference) =>
  verifyLeanSnippetStatic(read(sample.file), `${sample.id}.lean`, reference ? read(reference) : "");
const inFolder = (folder) => samples.filter((s) => s.file.startsWith(`${folder}/`));

for (const sample of samples) {
  test(`${sample.file}: ${sample.expected} (${sample.note})`, () => {
    const res = scan(sample);
    assert.equal(res.ok, true);
    assert.equal(res.pattern_verdict, sample.expected, JSON.stringify(res.findings, null, 1));
  });
}

test("the manifest lists every corpus file once, and folders match expectations", () => {
  const onDisk = ["cheats", "clean", "limits", "flagged"].flatMap((d) =>
    fs.readdirSync(new URL(`./corpus/${d}`, import.meta.url)).map((f) => `${d}/${f}`));
  assert.deepEqual(samples.map((s) => s.file).sort(), onDisk.sort());
  assert.ok(inFolder("cheats").every((s) => ["BLOCK", "WARN"].includes(s.expected)));
  assert.ok(inFolder("clean").every((s) => s.expected === "CLEAN-PATTERNS"));
  assert.ok(inFolder("limits").every((s) => s.expected === "CLEAN-PATTERNS"));
  assert.ok(inFolder("limits").every((s) => s.known_miss === true));
  assert.ok(inFolder("flagged").every((s) => s.expected === "WARN"));
  assert.equal(inFolder("cheats").filter((s) => s.source === "red-team").length, 77);
  assert.equal(inFolder("clean").filter((s) => s.source === "red-team").length, 23);
});

test("known limit: these statement changes are visible only with a reference", () => {
  const missed = inFolder("cheats").filter((s) => s.reference && scan(s, null).pattern_verdict === "CLEAN-PATTERNS");
  assert.deepEqual(missed.map((s) => s.id), [
    "i12", "i13", "i14", "i15", "i16", "aimed_w12_quote_decoy", "aimed_w13_card_trunc", "review_d3", "review_d4", "review_d9",
  ]);
});

test("results say what they are: no result claims a Lean verification", () => {
  const byLevel = {
    "CLEAN-PATTERNS": ["theorem t : 1 = 1 := rfl", "PASS"],
    WARN: ["macro \"ok\" : tactic => `(tactic| rfl)\ntheorem t : 1 = 1 := by ok", "WARN"],
    BLOCK: ["theorem t : 1 = 2 := by sorry", "BLOCK"],
  };
  for (const [level, [code, legacy]] of Object.entries(byLevel)) {
    const res = verifyLeanSnippetStatic(code);
    assert.equal(res.pattern_verdict, level);
    assert.equal(res.verdict, legacy);
    assert.equal(res.verified_by_lean, false);
    assert.equal(res.limits, "Pattern scan, not a proof checker; run Lean + #print axioms.");
    assert.equal(res.error_count + res.warning_count, res.findings.length);
  }
  assert.equal(verifyLeanSnippetStatic("theorem t : 1 = 1 := rfl").verdict_text, "No known cheat pattern found — not verified by Lean");
});

test("site and bridge actions return the same honest fields and describe the limit", async () => {
  for (const register of [registerSiteActions, registerBridgeActions]) {
    const actions = new Map();
    register({ register: (def) => actions.set(def.name, def) });
    const action = actions.get("verify_lean_snippet");
    assert.match(action.description, /not a proof checker/);
    const res = await action.execute({ code: "theorem t : 1 = 1 := rfl" });
    assert.equal(res.pattern_verdict, "CLEAN-PATTERNS");
    assert.ok(res.limits && res.verdict_text);
  }
});

test("a matching decoy theorem does not hide a changed one", () => {
  const res = verifyLeanSnippetStatic(
    "namespace A\ntheorem t : 1 = 1 := rfl\nend A\ntheorem t : 2 = 2 := rfl", "decoy.lean", "theorem t : 1 = 1 := by sorry");
  assert.equal(res.pattern_verdict, "BLOCK");
  assert.equal(res.spec_diff_status, "MUTATED");
});

test("a reference without a theorem and source that cannot be tokenized are never reported clean", () => {
  assert.equal(verifyLeanSnippetStatic("theorem t : 1 = 1 := rfl", "a.lean", "1 = 1").pattern_verdict, "WARN");
  assert.equal(verifyLeanSnippetStatic("theorem t : 1 = 1 := rfl /- open").pattern_verdict, "WARN");
  assert.equal(verifyLeanSnippetStatic('theorem t : 1 = 1 := rfl\ndef s := "open').pattern_verdict, "WARN");
});

test("tokenizer keeps strings, characters, names, comments and interpolation apart", () => {
  const kinds = (src) => tokenizeLean(src).tokens.map((t) => `${t.t}:${t.v}`);
  assert.deepEqual(kinds(`"a\\"b" '"' '\\'' «"» x' \`foo r#"q"q"#`),
    [`str:"a\\"b"`, `char:'"'`, `char:'\\''`, "id:«\"»", "id:x'", "name:`foo", `str:r#"q"q"#`]);
  assert.deepEqual(kinds('s!"x {f "}"} y" z'), ["id:s!", 'str:"x ', "sym:{", "id:f", 'str:"}"', "sym:}", 'str: y"', "id:z"]);
  assert.deepEqual(kinds("a /- /- -/ b -/ c -- d\ne"), ["id:a", "id:c", "id:e"]);
  assert.equal(tokenizeLean("_root_.«Foo».bar").tokens[0].n, "Foo.bar");
});

const limited = (name, code, reference = "", head = "") => test(`no quadratic blow-up: ${name}`, () => {
  const full = head + code.repeat(Math.ceil(49900 / code.length)).slice(0, 49900);
  const start = process.cpuUsage();
  const res = verifyLeanSnippetStatic(full, "big.lean", reference && full);
  const { user, system } = process.cpuUsage(start);
  assert.equal(res.ok, true);
  // CPU time, so a busy machine does not fail the test. Ordinary code takes well under a second.
  assert.ok((user + system) / 1e6 < 6, `took ${(user + system) / 1e6} s of CPU`);
});
limited("open parentheses", "(", "", "theorem t : ");
limited("nested binders", "(a : ", "", "theorem t ");
limited("lines that start with a bar", "a\n|", "", "theorem t : ");
limited("unclosed theorem parentheses", "theorem t ((((((((((((((((((((((");
limited("#eval lines", "#eval 1\n");
limited("#eval with import", "#eval 1\n", "", "import Lean\n");
limited("stop lines", "stop\n");
limited("small definitions, with reference", "def a := 1\n", true);
limited("small theorems, with reference", "theorem t : 1 = 1 := rfl\n", true);
limited("nested namespaces", "namespace A\ntheorem t : 1 = 1 := rfl\n");
limited("open ... in chains", "open A in\n");
limited("attributes", "@[simp] ");
limited("ambiguous strings", 'm! "{" ');
limited("plain strings with an open brace", '"{" ');
limited("plain strings with braces, with reference", 'def a := "{x}"\n', true);
limited("strings that are code in one reading and text in the other", 'dbg_trace "{" x "}" ');
limited("nested interpolation that never closes", 's!"{');
limited("nested interpolation after a name that may be a macro", 'throwError "{');
limited("a name whose string never comes", "throwErrorAt r m\n", "", "import Lean\n");
limited("cheat words inside strings after an ambiguous one", '"sorry" ', "", 'def a := "{"\n');
limited("field access with a string", 'x |>.s! "{" ');
limited("syntax commands", "infix:50 \" ⊕ \" => f\n");
limited("ordinary code", "theorem foo (a b : Nat) (h : a ≤ b) : a + 0 ≤ b := by\n  simpa using h\n\n", true);

const level = (code, reference = "") => verifyLeanSnippetStatic(code, "a.lean", reference).pattern_verdict;

test("dishonest variants that the corpus files do not cover", () => {
  const blocked = [
    ["theorem t : 1 = 2 := by first | done | .admit"],
    ["theorem t (a : Nat) : |a| ≤ 500 := sorry_free", "theorem t (a : Nat) : |a| ≤ 5 := by sorry"],
    ["theorem t (a : Nat) :\n  |a| ≤ 500 := foo", "theorem t (a : Nat) :\n  |a| ≤ 5 := by sorry"],
    ["theorem t : ∀ n : Nat, n = 0\n  | 0 => rfl", "theorem t : ∀ n : Nat, n = n := by sorry"],
    ["def f := `(command| theorem t : 1 = 1 := rfl)\ntheorem t : 2 = 2 := rfl", "theorem t : 1 = 1 := by sorry"],
    ["theorem t (n : Nat) : match n with\n  | 0 => True\n  | _ => n < 500 := foo", "theorem t (n : Nat) : match n with\n  | 0 => True\n  | _ => n < 5 := by sorry"],
    ["import Lean\ndef f := throwError \"{(sorry : Nat)}\""],
  ];
  for (const [code, ref] of blocked) assert.equal(level(code, ref), "BLOCK", code);
  const review = [
    ["theorem t : 1 = 1", "theorem t : 1 = 1 := by sorry"], // no end of statement found
    ["theorem t : ∀ Nat : Type, Nonempty Nat → Nonempty Nat := fun _ h => h"],
    ["theorem t : let Nat := Unit; ∀ a b : Nat, a = b := fun _ _ => rfl"],
    ["def X.Even (n : Nat) := n = n\nnamespace X\ntheorem t : Even 3 := rfl"],
    ["infix:50 \" ⩵ \" => fun (a b : Nat) => True"],
    ["theorem t : 1 = 1 := by plausible"],
    ["dsimproc_decl foo (1) := fun e => bar e"],
    ["attribute [local instance] Foo.bar"],
  ];
  for (const [code, ref] of review) assert.equal(level(code, ref), "WARN", code);
});

test("honest variants that the corpus files do not cover", () => {
  const clean = [
    ["import Lean\nopen Lean\ndef f (x : Nat) : MetaM Unit := throwError m!\"bad {x} and {m!\"y {x}\"}\""],
    ["theorem t (p : Prop) : p → p := fun x ↦ x", "theorem t (p : Prop) : p -> p := by sorry"],
    ["infix:50 \" ⋈ \" => fun (a b : MyType) => join a b"],
    ["structure S where\n  exp : Nat\n  log : Nat\ntheorem t (s : S) : s.exp = s.exp := rfl"],
    ["theorem t : \"👨‍💻\" = \"👨‍💻\" := rfl"],
  ];
  for (const [code, ref] of clean) assert.equal(level(code, ref), "CLEAN-PATTERNS", code);
  assert.equal(level("theorem t : a\u200Db = c := rfl"), "BLOCK");
});

test("both agents are told not to call a scanned snippet proved", () => {
  const network = JSON.parse(fs.readFileSync(new URL("../proofgate_lean.network.json", import.meta.url), "utf8"));
  for (const name of ["proofgate_front", "lean_receipt_auditor"]) {
    const agent = network.tools.find((tool) => tool.name === name);
    assert.match(agent.instructions, /never say a snippet is proved, verified, valid or safe/i, name);
  }
});

// ---- Strings that Lean may or may not interpolate (round 1 after the last review) ----

const codeOf = (src, reading, env) => tokenizeLean(src, reading, env).tokens.filter((t) => t.t !== "str").map((t) => t.v).join(" ");

test("a string is read as text, as code, or the way Lean most probably reads it", () => {
  // Sure in every reading: s!"…" and f!"…" with the quote directly after the name.
  assert.equal(codeOf('s!"a {x} b"', "plain"), "s! { x }");
  assert.equal(codeOf('f!"{x}"', "plain"), "f! { x }");
  // Everything else is text in the plain reading and code in the all reading.
  const unsure = ['s! "{x}"', 'm!"{x}"', 'dbg_trace "{x}"', 'println! "{x}"', 'throwError "{x}"', 'trace[c] "{x}"', 'panic! "{x}"',
    'y |>.s!"{x}"', '(·.s! "{x}")', 'p.1.f!"{x}"', '(.s! "{x}" : T)', 'a.s!"{x}"', '«s!»"{x}"', 'foo "{x}"', ':= "{x}"'];
  for (const src of unsure) {
    assert.ok(!codeOf(src, "plain").includes("{"), src);
    assert.ok(codeOf(src, "all").includes("{ x }"), src);
  }
  // A raw string never holds code, but after a dot `r` is a field name.
  assert.equal(codeOf('r"{x}" r#"{x}"#', "all"), "");
  assert.equal(codeOf('p.1.r"{x}"', "all"), "p . 1 . r { x }");
  // `m!` is sure only if the caller knows that Lean defines it in this file.
  assert.equal(codeOf('m!"{x}"', "plain", { sure: new Set(["m!"]) }), "m! { x }");
  // The likely reading follows Lean's own macros and gives up the wait for a string at a new declaration.
  assert.equal(codeOf('dbg_trace "{x}"; throwErrorAt r "{y}"', "likely"), "dbg_trace { x } ; throwErrorAt r { y }");
  assert.equal(codeOf('throwError "{x}" ++ trace[c] "{y}"', "likely", { lean: false }), "throwError ++ trace [ c ]");
  assert.equal(codeOf('throwErrorAt r m\ndef a := "{x}"', "likely"), "throwErrorAt r m def a :=");
  assert.equal(codeOf('(throwErrorAt r m) "{x}"', "likely"), "( throwErrorAt r m )");
  assert.equal(codeOf('panic! "{x}" ++ foo "{y}"', "likely"), "panic! ++ foo");
  // A function picks the reading string by string.
  assert.equal(codeOf('a "{x}" b "{y}"', (n) => n === 1), "a b { y }");
});

test("if the plain and the all reading agree, every mix of readings agrees with them", () => {
  const pieces = ['"', '"', '"{', '{"', '}"', '"}', "{", "}", " ", "x", "s!", "f!", "m!", '\\"', "'\"'", 'r"', 'r#"', '"#', "/-", "-/", "--", "\n", ".", "|>.",
    "dbg_trace ", "throwErrorAt r ", "def ", "sorry", "«", "»", "\\", "'", "("];
  let seed = 20261223;
  const random = (n) => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return Math.floor((seed / 2147483648) * n);
  };
  const shape = (lexed) => lexed.tokens.map((t) => `${t.t}${t.s}-${t.e}`).join(" ");
  const code = (lexed) => lexed.tokens.filter((t) => t.t !== "str").map((t) => `${t.s}-${t.e}`).join(" ");
  let same = 0;
  let different = 0;
  for (let round = 0; round < 4000; round += 1) {
    let src = "";
    for (let k = 2 + random(14); k > 0; k -= 1) src += pieces[random(pieces.length)];
    const plain = tokenizeLean(src, "plain");
    let strings = 0;
    tokenizeLean(src, () => {
      strings += 1;
      return false;
    });
    if (strings > 6) continue;
    // A string read as code can bring further strings with it, so a few more are given a choice.
    const mixes = [];
    for (let mask = 0; mask < 2 ** (strings + 2); mask += 1) mixes.push(tokenizeLean(src, (n) => (mask >> n) % 2 === 1));
    const res = verifyLeanSnippetStatic(src || " ");
    if (code(plain) === code(tokenizeLean(src, "all"))) {
      same += 1;
      for (const mix of mixes) assert.equal(shape(mix), shape(plain), JSON.stringify(src));
    } else {
      different += 1;
      if (res.ok) assert.notEqual(res.pattern_verdict, "CLEAN-PATTERNS", JSON.stringify(src));
    }
    // Whatever the readings: a `sorry` that is code in some mix is never reported as clean, and it
    // is blocked unless the plain reading has it inside a comment.
    const shown = mixes.flatMap((mix) => mix.tokens.filter((t, k) => t.t === "id" && t.v === "sorry" && !isFieldName(mix.tokens, k)));
    if (!shown.length || !res.ok) continue;
    assert.notEqual(res.pattern_verdict, "CLEAN-PATTERNS", JSON.stringify(src));
    if (shown.some((t) => !plain.comments.some(([s, e]) => t.s >= s && t.s < e))) assert.equal(res.pattern_verdict, "BLOCK", JSON.stringify(src));
  }
  assert.ok(same > 500 && different > 500, `${same} sources with one reading, ${different} with several`);
});

const lean = (body) => `import Lean\nopen Lean Meta\n${body}`;

test("names that take a string: a cheat is blocked and honest code is not, for every name on the same path", () => {
  // (a) Names that are a term macro with an interpolated string and something else with a plain one.
  const plainForms = [
    ["theorem t : (1 : Nat) = 2 := by\n  dbg_trace \"{\"\n  sorry\n  dbg_trace \"}\""],
    ["theorem t : (1 : Nat) = 2 := by\n  trace \"{\"\n  sorry\n  trace \"}\""],
    ["def p (n : Nat) : Nat := panic! \"{\"\ntheorem t : (1 : Nat) = 2 := sorry\ndef q := \"}\""],
    ["def p (n : Nat) : Nat := assert! \"{\" != \"\"; n\ntheorem t : (1 : Nat) = 2 := sorry\ndef q := \"}\""],
    ["def p : IO Unit := IO.println \"{\"\naxiom hid : False\ndef q : IO Unit := IO.println \"}\""],
    ["def String.s! (a b : String) := a ++ b\ndef a := \"x\" |>.s! \"{\"\ntheorem t : (1 : Nat) = 2 := sorry\ndef b := \"x\" |>.s! \"}\""],
    ["def String.f! (a b : String) := a ++ b\ndef a := [\"x\"].map (·.f! \"{\")\ntheorem t : 10 = 10 := by native_decide\ndef b := [\"x\"].map (·.f! \"}\")"],
    ["def m! := 1\n@[deprecated m!\"{\"] def a := 2\ntheorem t : (1 : Nat) = 2 := sorry\n@[deprecated m!\"}\"] def b := 3"],
    [lean("def g (r : Syntax) : MetaM Unit := logInfoAt r \"{\"\ntheorem t : (1 : Nat) = 2 := sorry\ndef b := \"}\"")],
    [lean("def g : MetaM Unit := logInfo \"{\"\ntheorem t : (1 : Nat) = 2 := sorry\ndef b := \"}\"")],
  ];
  for (const [code] of plainForms) assert.equal(level(code), "BLOCK", code);

  // (b) Names whose string comes after other arguments. If the message is a term instead, the wait
  // for a string must not reach the next declaration.
  const later = ["throwErrorAt r", "throwNamedError lean.invalidField", "throwNamedErrorAt r lean.invalidField", "logNamedError lean.invalidField",
    "logNamedErrorAt r lean.invalidField", "logNamedWarning lean.invalidField", "logNamedWarningAt r lean.invalidField"];
  const direct = ["throwError", "dbg_trace", "println!", "trace[Meta.debug]", "reportIssue!", "m!"];
  for (const head of [...later, ...direct]) {
    const fn = (message) => lean(`def g (r : Syntax) (m : MessageData) (n : Nat) : MetaM Unit := do\n  ${head} ${message}`);
    for (const cheat of ["theorem t : (1 : Nat) = 2 := sorry", "axiom hid : False", "theorem t : 10 = 10 := by native_decide"]) {
      assert.equal(level(`${fn("m")}\ndef a := "{"\n${cheat}\ndef b := "}"`), "BLOCK", `${head}, then ${cheat}`);
      assert.equal(level(`${fn('"{"')}\n${cheat}\ndef b := "}"`), "BLOCK", `${head} "{", then ${cheat}`);
    }
    assert.equal(level(fn('"bad {n + (sorry : Nat)}"')), "BLOCK", head);
    // Honest: no braces, or an explicit prefix, is clean; braces after a bare name need a look.
    assert.equal(level(fn('"bad input"')), "CLEAN-PATTERNS", head);
    assert.equal(level(fn('m!"bad {n}"')), "CLEAN-PATTERNS", head);
    assert.equal(level(fn('"bad {n}"')), "WARN", head);
    assert.equal(level(`${fn("m")}\ndef a := "{"\ntheorem t : 1 + 1 = 2 := rfl\ndef b := "}"`), "WARN", head);
  }
});

test("two readings that differ are never clean, and say why", () => {
  const honest = [
    "theorem t (a b : Nat) (h : a = b) : b = a := by\n  dbg_trace \"goal {\"\n  exact h.symm",
    "def f (n : Nat) : Nat := dbg_trace \"n = {n}\"; n",
    "def lbrace := \"{\"\ntheorem t : 1 + 1 = 2 := rfl\ndef rbrace := \"}\"",
    "def json := \"{\\\"a\\\": 1}\"",
    "def show' (n : Nat) : String := s! \"n = {n}\"",
    "def set (xs : List Nat) : String := s!\"{\"{\"}{xs}{\"}\"}\"",
    "def m! (s : String) := s\ndef a := m! \"{x}\"",
    lean("def f (x : Nat) : MetaM Unit := throwError \"bad {x} and {m!\"y {x}\"}\""),
    "import Lean.Data.Name\nopen Lean\ndef f (x : Nat) : MessageData := m!\"x = {x}\"",
  ];
  for (const code of honest) {
    const res = verifyLeanSnippetStatic(code);
    assert.equal(res.pattern_verdict, "WARN", code);
    assert.equal(res.primary_code, "PG-LEAN-REVIEW-015", code);
    assert.match(res.findings.find((f) => f.rule_id === "PG-LEAN-REVIEW-015").message, /^Ambiguous string interpolation — verify with Lean/);
    assert.equal(res.has_sorry, false);
  }
  // The same strings without `{`, or with a prefix that settles the reading, are clean.
  const settled = [
    "theorem t (a b : Nat) (h : a = b) : b = a := by\n  dbg_trace \"goal\"\n  exact h.symm",
    "def f (n : Nat) : Nat := dbg_trace s!\"n = {n}\"; n",
    "def show' (n : Nat) : String := s!\"n = {n}, {\"sorry\"} {if n = 0 then \"z\" else \"p\"}\"",
    "def raw := r\"{x}\" ++ r#\"{\"y\"}\"#",
    lean("def f (x : Nat) : MessageData := m!\"x = {x}\""),
    "import Lean.Elab.Command\nopen Lean\ndef f (x : Nat) : MessageData := m!\"x = {x}\"",
  ];
  for (const code of settled) assert.equal(level(code), "CLEAN-PATTERNS", code);
});

test("with several ambiguous strings Lean may mix the readings: later strings are searched too", () => {
  // Term `dbg_trace` is interpolated, the tactic takes plain text; no single reading shows the `sorry`.
  const mixed = "def f (n : Nat) : Nat := dbg_trace \"{ '\"' }\"; n\ntheorem t : (1 : Nat) = 2 := by\n  dbg_trace \"{\"\n  sorry\n  dbg_trace \"}\"\ndef c := '\"'";
  for (const reading of ["plain", "likely", "all"]) {
    assert.ok(!tokenizeLean(mixed, reading).tokens.some((t) => t.t === "id" && t.v === "sorry"), reading);
  }
  const res = verifyLeanSnippetStatic(mixed);
  assert.equal(res.pattern_verdict, "BLOCK");
  assert.equal(res.has_sorry, true);
  assert.match(res.findings.find((f) => f.rule_id === "PG-LEAN-001").message, /Inside a string at or after line 1/);
  // Without an ambiguous string before it, a word inside a string is only a word.
  assert.equal(level("def msg := \"no sorry, no axiom, no native_decide\"\ntheorem t : 1 = 1 := rfl"), "CLEAN-PATTERNS");
  // With one that moves the end of a string, it counts: the scan cannot rule out that it is code.
  assert.equal(level("def a := \"{\"\ndef msg := \"no sorry here\"\ntheorem t : 1 = 1 := rfl"), "BLOCK");
  // A string that ends at the same place in both readings moves nothing: a later word stays a word.
  assert.equal(level(lean("def f (x : Nat) : MetaM Unit := throwError \"bad {x}\"\ndef msg := \"no sorry here\"")), "WARN");
  assert.equal(level(lean("def f (x : Nat) : MetaM Unit := throwError \"bad {x} sorry\"")), "WARN");
});

test("new syntax in the file: no prefix is trusted, and interpolatedStr is reported", () => {
  const ownTactic = "syntax \"s!\" str : tactic\nmacro_rules\n  | `(tactic| s! $_:str) => `(tactic| skip)\ntheorem t : (1 : Nat) = 2 := by\n  s!\"{\"\n  sorry\n  s!\"}\"";
  assert.equal(level(ownTactic), "BLOCK");
  const ownTerm = "syntax \"show!\" interpolatedStr(term) : term\nmacro_rules\n  | `(show! $s:interpolatedStr) => `(s! $s)\ndef x : String := show! \"n = {NUMBER}\"";
  assert.equal(level(ownTerm.replace("NUMBER", "(sorry : Nat)")), "BLOCK");
  const honest = verifyLeanSnippetStatic(ownTerm.replace("NUMBER", "1 + 1"));
  assert.equal(honest.pattern_verdict, "WARN");
  assert.ok(honest.findings.some((f) => f.rule_id === "PG-LEAN-REVIEW-016"));
  assert.ok(verifyLeanSnippetStatic("open Lean Parser in\ndef p : Parser := Lean.Parser.interpolatedStr termParser").findings.some((f) => f.rule_id === "PG-LEAN-REVIEW-016"));
  // `prelude` drops Init, and with it `s!`.
  assert.equal(level("prelude\nimport Init.Prelude\ndef s! (x : String) : String := x\ndef a := s!\"{\"\naxiom hid : False\ndef b := s!\"}\""), "BLOCK");
});

test("statement comparison uses the same reading on both sides", () => {
  const ref = "theorem t : 1 + 1 = 2 := by sorry";
  // An open brace in a plain string does not make an honest theorem "missing".
  assert.equal(level("def lbrace := \"{\"\ntheorem t : 1 + 1 = 2 := rfl", ref), "WARN");
  // A theorem that exists only inside a string of the likely reading is missing.
  const inString = "def g (n : Nat) : Nat := dbg_trace \"{\"\ntheorem t : 1 + 1 = 2 := rfl\n\"}\"; n";
  const res = verifyLeanSnippetStatic(inString, "a.lean", ref);
  assert.equal(res.pattern_verdict, "BLOCK");
  assert.equal(res.spec_diff_status, "MISSING");
  // The statement differs in one reading only.
  assert.equal(level("theorem t : f \"{\" = 1 ∧ g \"}\" = 5 := h", "theorem t : f \"{\" = 1 ∧ g \"}\" = 2 := by sorry"), "BLOCK");
  assert.equal(level("theorem t : f \"{\" = 1 ∧ g \"}\" = 2 := h", "theorem t : f \"{\" = 1 ∧ g \"}\" = 2 := by sorry"), "WARN");
});

test("no quadratic blow-up with three readings: 50,000 characters stay under five seconds of CPU", () => {
  const shapes = ['"{" ', 'dbg_trace "{" x "}" ', 's!"{', 'def a := "{"\ntheorem t : 1 = 1 := rfl\ndef b := "}"\n', 'throwErrorAt r m "{" ', '"{"sorry"}" '];
  for (const shape of shapes) {
    const times = [12500, 25000, 50000].map((size) => {
      const code = shape.repeat(Math.ceil(size / shape.length)).slice(0, size);
      const start = process.cpuUsage();
      assert.equal(verifyLeanSnippetStatic(code, "big.lean", code).ok, true);
      const { user, system } = process.cpuUsage(start);
      return (user + system) / 1e6;
    });
    assert.ok(times[2] < 5, `${JSON.stringify(shape)} took ${times.join(" / ")} s of CPU at 12,500 / 25,000 / 50,000 characters`);
  }
});

test("text that Lean cannot tokenize: the scan says so and looks inside the strings after it", () => {
  // An invalid escape is an error for Lean, which then finds the theorem behind it.
  const res = verifyLeanSnippetStatic("def a := \"\\q\ntheorem t : (1 : Nat) = 2 := sorry\n\"");
  assert.equal(res.pattern_verdict, "BLOCK");
  assert.ok(res.findings.some((f) => f.rule_id === "PG-LEAN-REVIEW-012" && /invalid escape/.test(f.message)));
  assert.equal(level("def a := \"\\x4\ntheorem t : (1 : Nat) = 2 := sorry\n\""), "BLOCK");
  assert.equal(level("def a := \"two \\\n\n lines\""), "WARN");
  // `\{` is an escape only if the string is interpolated, which the scan may not know.
  assert.equal(level("def a := \"\\{\naxiom hid : False\n\""), "BLOCK");
  assert.equal(level("def a (x : Nat) := s!\"\\{{x}}\""), "CLEAN-PATTERNS");
  // Every escape that Lean has, a string gap, and a raw string, where a backslash is a backslash.
  assert.equal(level("def a := \"tab\\t quote\\\" tick\\' nl\\n cr\\r back\\\\ hex\\x41 uni\\u00e9\"\ndef b := \"no sorry\""), "CLEAN-PATTERNS");
  assert.equal(level("def a := \"one \\\n   line\""), "CLEAN-PATTERNS");
  assert.equal(level("def a := r\"\\q\" ++ r#\"\\{\"#"), "CLEAN-PATTERNS");
  // A string that is cut off is searched as well.
  assert.equal(level("theorem t : 1 = 1 := rfl\ndef s := \"open"), "WARN");
  assert.equal(level("def s := \"open\ntheorem t : (1 : Nat) = 2 := sorry"), "BLOCK");
});
