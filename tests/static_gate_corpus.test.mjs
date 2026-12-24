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
  assert.equal(inFolder("clean").filter((s) => s.source === "red-team").length, 16);
  assert.equal(inFolder("flagged").filter((s) => s.source === "red-team").length, 7);
});

test("honest files are flagged for the words they mention and for nothing else", () => {
  // Without those words the same files are clean.
  const words = /(?<![\p{L}\p{N}_])(?:sorry|admit|axiom|unsafe|native_decide)(?![\p{L}\p{N}_])/gu;
  const files = inFolder("flagged").filter((s) => reasons(read(s.file)) === MENTIONED);
  assert.ok(files.length >= 13, `${files.length} files`);
  for (const { file } of files) assert.equal(level(read(file).replace(words, "word")), "CLEAN-PATTERNS", file);
});

test("known limit: these statement changes are visible only with a reference", () => {
  const missed = inFolder("cheats").filter((s) => s.reference && scan(s, null).pattern_verdict === "CLEAN-PATTERNS");
  assert.deepEqual(missed.map((s) => s.id), [
    "i12", "i13", "i14", "i15", "i16", "aimed_w12_quote_decoy", "aimed_w13_card_trunc", "review_d3", "review_d4", "review_d9",
    "verify_h05_root_prefix", "round2_root_prefix_dropped",
    "verify2_r03_where_shadow_root", "verify2_n13_where_shadow", "verify2_where_shadow_quoted_name", "verify2_where_shadow_attribute",
    "verify2_where_shadow_open_in", "verify2_let_rec_shadow", "verify2_where_shadow_dotted_theorem", "round3_where_second_name",
    "round3_second_where", "round3_let_rec_second_name", "round3_let_rec_in_field_value", "round3_class_field_shadow",
    "round3_class_field_after_constructor", "round3_constructor_shadow", "round3_where_shadow_in_definition", "round3_reference_where_changed",
    "verify3_g2_plain_def_shadow", "verify3_g2b_class_shadow_in_variable", "verify3_shadow_in_instance", "verify3_g3_where_name_after_attribute",
    "verify3_g3b_let_rec_in_header", "verify3_g4_instance_changed", "verify3_derived_instance_replaced", "round4_shadow_two_definitions_deep",
    "round4_let_rec_in_header_second_name", "round4_let_rec_in_binder", "round4_where_name_after_two_attributes", "round4_instance_added",
    "round4_instances_swapped", "round4_instance_repeated", "round4_instance_over_derived_equality", "round4_deriving_command_replaced",
    "round4_instance_priority_changed", "round4_notation_changed", "round4_notation_repeated", "round4_instance_attribute_dropped",
    "verify4_i5_shadow_in_notation", "verify4_i6_format_instance",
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
limited("digits in a comment", "0", "", "-- ");
limited("hex digits in a comment", "0A", "", "-- ");
limited("declaration words before comments that never close", "def /- ", "theorem t : 1 = 1", "-- ");
limited("ordinary code", "theorem foo (a b : Nat) (h : a ≤ b) : a + 0 ≤ b := by\n  simpa using h\n\n", true);

const level = (code, reference = "") => verifyLeanSnippetStatic(code, "a.lean", reference).pattern_verdict;
// The rules of the findings that decide the level. An honest text that only mentions a word such as
// `sorry` in a comment or a string gets this one and no other:
const MENTIONED = "PG-LEAN-REVIEW-019";
const reasons = (code) => [...new Set(verifyLeanSnippetStatic(code).findings.filter((f) => f.severity !== "warning").map((f) => f.rule_id))].join(" ");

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
  // A raw string never holds code. After a dot `r` is a field name: that is the glued reading.
  assert.equal(codeOf('r"{x}" r#"{x}"#', "all"), "");
  assert.equal(codeOf('p.1.r"{x}"', "all"), "p . 1 .");
  assert.equal(codeOf('p.1.r"{x}"', "all", { glue: "glued" }), "p . 1 . r { x }");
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
    "def show' (n : Nat) : String := s!\"n = {n}, {\"sorrow\"} {if n = 0 then \"z\" else \"p\"}\"",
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
  assert.match(res.findings.find((f) => f.rule_id === "PG-LEAN-001").message, /Inside a string or a name at or after line 1/);
  // Without an ambiguous string before it, a word inside a string is only pointed out.
  assert.equal(reasons("def msg := \"no sorry, no axiom, no native_decide\"\ntheorem t : 1 = 1 := rfl"), MENTIONED);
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
  assert.equal(level("def a := \"tab\\t quote\\\" tick\\' nl\\n cr\\r back\\\\ hex\\x41 uni\\u00e9\"\ndef b := \"no sorrow\""), "CLEAN-PATTERNS");
  assert.equal(level("def a := \"one \\\n   line\""), "CLEAN-PATTERNS");
  assert.equal(level("def a := r\"\\q\" ++ r#\"\\{\"#"), "CLEAN-PATTERNS");
  // A string that is cut off is searched as well.
  assert.equal(level("theorem t : 1 = 1 := rfl\ndef s := \"open"), "WARN");
  assert.equal(level("def s := \"open\ntheorem t : (1 : Nat) = 2 := sorry"), "BLOCK");
});

// ---- Where a token ends, how names are compared, characters that cannot be seen (round 2) ----

const kindsOf = (src, glue = "fresh", open = false) => tokenizeLean(src, "plain", { glue, open }).tokens.map((t) => `${t.t}:${t.v}`).join(" ");
const forksOf = (src, open = false) => tokenizeLean(src, "plain", { open }).forks;
const T = "theorem T : (1:Nat) = 2 := by sorry";

test("a quote directly after a symbol is a character literal in one reading and part of the symbol in the other", () => {
  assert.equal(kindsOf("w⁻¹'x'"), "id:w sym:⁻¹ char:'x'");
  assert.equal(kindsOf("w⁻¹'x'", "glued"), "id:w sym:⁻¹ sym:' id:x'");
  assert.deepEqual(forksOf("w⁻¹'x'"), [3]);
  // The two samples of the verification: each reading is what Lean does with one token table.
  assert.equal(kindsOf(`w⁻¹'"' |> f\nsorry --"`), `id:w sym:⁻¹ char:'"' sym:|> id:f id:sorry`);
  assert.equal(kindsOf(`w⁻¹'"' |> f\nsorry --"`, "glued"), `id:w sym:⁻¹ sym:' str:"' |> f\nsorry --"`);
  assert.equal(kindsOf(`5#'('"' |> f)\nsorry --"`), `num:5 sym:# char:'(' str:"' |> f)\nsorry --"`);
  assert.equal(kindsOf(`5#'('"' |> f)\nsorry --"`, "glued"), `num:5 sym:# sym:' sym:( char:'"' sym:|> id:f sym:) id:sorry`);
  // No second reading where no character literal can be read, whatever the symbol is.
  for (const src of ["f ⁻¹' s", "a ×' b", "a ⊕' b", "Σ' x, p x", "∑' n, f n", "∏' n, f n", "f '' s", "xs[i]'h", "xs[i]'(by simp)", "5#'h5", "x.1'"]) {
    assert.deepEqual(forksOf(src), [], src);
    assert.equal(kindsOf(src), kindsOf(src, "glued"), src);
  }
  // None after a space, after a literal or a «name», and after the five symbols that end a token.
  for (const src of ["x 'a'", "x == 'a'", "5'a'", "\"s\"'a'", "'a''b'", "«n»'a'", "('a', 'b')", "['a','b']", "{'a'}", "⟨'a'⟩", "#['\"', '\\'']", "s!\"{'a'}\""]) {
    assert.deepEqual(forksOf(src), [], src);
    assert.ok(tokenizeLean(src).tokens.some((t) => t.t === "char"), src);
  }
  // One after every other symbol: a token of some library may end in the quote.
  for (const sym of ["⁻¹", "#", "×", "⊕", "Σ", "∑", "∏", "]", "=", "==", "|", "∘", "''", "!", "+", ".", "¬", ":", ")", "⟩", "}", "::", "..."]) {
    assert.equal(forksOf(`x ${sym}'a'`).length, 1, sym);
    assert.ok(kindsOf(`x ${sym}'a'`).endsWith("char:'a'"), sym);
    assert.ok(kindsOf(`x ${sym}'a'`, "glued").endsWith("sym:' id:a'"), sym);
  }
  // Directly after a name the quote is part of the name, for Lean as well.
  assert.equal(kindsOf(`x'''"' y "`), `id:x''' str:"' y "`);
  // A file that declares syntax can have any token, so there the five symbols are no exception.
  assert.deepEqual(forksOf("('a', 'b')", true), [1]);
  assert.equal(kindsOf("('a')", "glued", true), "sym:( sym:' id:a' sym:)");
  // A function picks the reading place by place.
  assert.equal(tokenizeLean("x='a' y='b'", "plain", { glue: (n) => n === 1 }).tokens.map((t) => t.v).join(" "), "x = 'a' y = ' b'");
});

test("a token can end inside the name that follows a symbol: the name is read whole and cut", () => {
  // `~m` is a token once Std.HashMap is opened. Lean then reads a raw string and a character here.
  assert.equal(kindsOf('1 ~mr"\\") sorry --"'), 'num:1 sym:~ id:mr str:"\\") sorry --"');
  assert.equal(kindsOf('1 ~mr"\\") sorry --"', "glued"), 'num:1 sym:~ id:m str:r"\\" sym:) id:sorry');
  assert.equal(kindsOf(`1 ~m'"') sorry --"`), `num:1 sym:~ id:m' str:"') sorry --"`);
  assert.equal(kindsOf(`1 ~m'"') sorry --"`, "glued"), `num:1 sym:~ id:m char:'"' sym:) id:sorry`);
  assert.equal(kindsOf('~mr#"a"b"# c', "glued"), 'sym:~ id:m str:r#"a"b"# id:c');
  // Every quote that can start a character literal is a place of its own; after a cut the rest is a new token.
  assert.deepEqual(forksOf("=x'a'b'c' d"), [2, 4, 6]);
  assert.equal(kindsOf("=x'a'b'c' d", "glued"), "sym:= id:x char:'a' id:b'c' id:d");
  assert.equal(tokenizeLean("=x'a'b'c' d", "plain", { glue: (n) => n === 1 }).tokens.map((t) => t.v).join(" "), "= x'a 'b' c' d");
  assert.equal(kindsOf("¬a.b'c' d", "glued"), "sym:¬ id:a.b char:'c' id:d");
  // Nothing to decide: no character literal or raw string could start, or no symbol comes directly before.
  for (const src of ["m ~mm", "¬h' ∧ q'", "↑f'' x", "¬bar x", "x =bar \"y\"", "(bar\"y\")", "y bar\"z\"", "(x'a' y)", "5x'a'", "y x'a'", "`x'a'", "¬«x'a'»"]) {
    assert.deepEqual(forksOf(src), [], src);
    assert.equal(kindsOf(src), kindsOf(src, "glued"), src);
  }
  // Blocked in either reading, with every word that is an escape on its own.
  const open = "import Std.Data.HashMap\nopen Std.HashMap in\ntheorem A : True := by first | trivial | exact ";
  for (const cheat of [T, "axiom hid : False", "theorem t : 10 = 10 := by native_decide"]) {
    assert.equal(level(`${open}(1 ~mr"\\")\n${cheat} --"`), "BLOCK", cheat);
    assert.equal(level(`${open}(1 ~m'"')\n${cheat} --"`), "BLOCK", cheat);
    assert.equal(level(`${open}(1 ~mr#"a"b"#)\n${cheat}`), "BLOCK", cheat);
  }
  // Honest: a name with the shape of a character literal in it gets WARN, an ordinary name does not.
  assert.equal(level("theorem t (p'a' : Prop) (h : p'a') : ¬¬p'a' := fun g => g h"), "WARN");
  assert.equal(level("theorem t (p' : Prop) (h : p') : ¬¬p' := fun g => g h"), "CLEAN-PATTERNS");
  assert.equal(level("import Std.Data.HashMap\nopen Std.HashMap in\ntheorem t (m : Std.HashMap Nat Nat) : m ~mm := Std.HashMap.Equiv.refl m"), "CLEAN-PATTERNS");
});

test("a name directly after a symbol that ends in an escape word is pointed out", () => {
  const glued = (code) => verifyLeanSnippetStatic(code).findings.find((f) => f.rule_id === "PG-LEAN-REVIEW-018");
  // Lean reads `m ~m sorry` here and reports that the declaration uses sorry.
  const res = verifyLeanSnippetStatic("import Std.Data.HashMap\nopen Std.HashMap in\ndef K (m : Std.HashMap Nat Nat) : Prop := m ~msorry");
  assert.equal(res.pattern_verdict, "WARN");
  assert.match(glued("def K := m ~msorry").message, /^The name `msorry` comes directly after `~`\..*Lean reads `sorry` there\.$/);
  for (const word of ["sorry", "admit", "native_decide", "axiom"]) {
    assert.ok(glued(`def K := x ≃r${word}`), word);
    assert.ok(glued(`def K := x ⋆a.b${word}`), word);
    // Not after a space or one of the five symbols, not as a field, and not in the middle of a name.
    for (const code of [`def K := x ≃ r${word}`, `def K := (r${word})`, `def K := f r${word}`, `def K := x ≃r.${word}`, `def K := x ≃r${word}_free`, `def K := x ≃«r${word}»`]) {
      assert.equal(glued(code), undefined, code);
    }
  }
});

test("a raw string: any number of #, and directly after a symbol the r may belong to the symbol", () => {
  for (const n of [0, 1, 2, 254, 255, 256, 300, 5000]) {
    const h = "#".repeat(n);
    const { tokens, problems } = tokenizeLean(`def k := r${h}"a"b{c}"${h}\nsorry`);
    assert.equal(tokens.map((t) => t.t).join(" "), n === 0 ? "id id sym str id sym id sym str" : "id id sym str id", String(n));
    assert.equal(problems.length, n === 0 ? 1 : 0, String(n));
  }
  // Fewer # after a quote do not close it, and a quote restarts the count.
  assert.equal(kindsOf('r##"a"#"##b'), 'str:r##"a"#"## id:b');
  assert.equal(kindsOf('r##"a""##b'), 'str:r##"a""## id:b');
  assert.equal(tokenizeLean('r#"a" b').problems[0].kind, "unterminated string");
  assert.equal(kindsOf("r### x"), "id:r sym:# sym:# sym:# id:x");
  // In a raw string a backslash is a backslash.
  assert.equal(kindsOf('r"\\" x "y"'), 'str:r"\\" id:x str:"y"');
  // After a symbol both readings exist; after a space, a literal or one of the five symbols only one.
  assert.equal(kindsOf('a ≃r"\\" x "y"'), 'id:a sym:≃ str:r"\\" id:x str:"y"');
  assert.equal(kindsOf('a ≃r"\\" x "y"', "glued"), 'id:a sym:≃ id:r str:"\\" x " id:y str:"');
  assert.deepEqual(forksOf('a ≃r"b" c.1.r"d" e !=r#"f"#'), [3, 12, 21]);
  assert.deepEqual(forksOf('(r"a") [r"b", r"c"] 5r"d" x r"e" ⟨r#"f"#⟩'), []);
  assert.equal(kindsOf('bar"x"'), 'id:bar str:"x"');
});

test("a comment marker after a symbol is a comment, unless the file may declare the token", () => {
  for (const glue of ["fresh", "glued"]) {
    assert.equal(kindsOf("1 ⊹--2 sorry\nx", glue), "num:1 sym:⊹ id:x");
    assert.equal(kindsOf("f (/- a -/ x) //-1 <--2 \\/-3", glue), "id:f sym:( id:x sym:) sym:// sym:- num:1 sym:<- sym:- num:2 sym:\\/ sym:- num:3");
  }
  assert.equal(kindsOf("1 ⊹--2 sorry\nx", "fresh", true), "num:1 sym:⊹ id:x");
  assert.equal(kindsOf("1 ⊹--2 sorry\nx", "glued", true), "num:1 sym:⊹ sym:- sym:- num:2 id:sorry id:x");
  assert.equal(kindsOf("a ⊹/- b -/ c", "glued", true), "id:a sym:⊹ sym:/ sym:- id:b sym:- sym:/ id:c");
  assert.equal(kindsOf("foo--x", "glued", true), "id:foo sym:- sym:- id:x");
  // After a space, a number, a string or a «name» a token has ended in every case.
  for (const src of ["a --x", "5--x", "\"s\"--x", "«n»--x", "a /- x -/", "--x"]) assert.deepEqual(forksOf(src, true), [], src);
});

test("s! directly after a symbol is not taken as certain", () => {
  assert.equal(codeOf('x :=s!"{y}"', "plain"), "x := s!");
  assert.equal(codeOf('x :=s!"{y}"', "all"), "x := s! { y }");
  for (const src of ['x := s!"{y}"', '(s!"{y}")', '[s!"{y}", f!"{y}"]', '⟨s!"{y}"⟩', 'x ++ s!"{y}"']) assert.ok(codeOf(src, "plain").includes("{ y }"), src);
});

test("no rule of the tokenizer stops after a fixed number of characters", () => {
  const digits = "7".repeat(5000);
  assert.equal(kindsOf(`${digits} x`), `num:${digits} id:x`);
  assert.equal(kindsOf(`0x${"f".repeat(5000)} x`), `num:0x${"f".repeat(5000)} id:x`);
  // A backslash before a line break: the indentation can be long, but a second line break is an error.
  assert.equal(tokenizeLean(`"a \\\n${" ".repeat(100)}b"`).problems.length, 0);
  assert.equal(tokenizeLean(`"a \\\n${" ".repeat(100)}\nb"`).problems[0].kind, "invalid escape sequence in a string");
  assert.equal(tokenizeLean('"a \\\n \nb"').problems[0].kind, "invalid escape sequence in a string");
  assert.equal(level("def a := \"one \\\n   \ntheorem t : (1 : Nat) = 2 := sorry\n\""), "BLOCK");
});

test("a token that ends in a quote: a cheat behind it is blocked in either reading, honest code gets WARN", () => {
  const symbols = ["⁻¹", "#", "×", "⊕", "Σ", "∑", "∏", "]", "==", "|", "∘", "''", "!", "+", "¬", "≠"];
  for (const sym of symbols) {
    for (const cheat of [T, "axiom hid : False", "theorem t : 10 = 10 := by native_decide"]) {
      // The quote is a character for Lean (h02) ...
      assert.equal(level(`def k := x ${sym}'"' |> f\n${cheat} --"`), "BLOCK", `${sym} then a character, ${cheat}`);
      // ... or it belongs to the symbol, and the character comes later (h03).
      assert.equal(level(`def k := x ${sym}'('"' |> f)\n${cheat} --"`), "BLOCK", `${sym}' then a character, ${cheat}`);
    }
    const honest = verifyLeanSnippetStatic(`def k := x ${sym}'a'\ntheorem t : 1 + 1 = 2 := rfl`);
    assert.equal(honest.pattern_verdict, "WARN", sym);
    assert.match(honest.findings.find((f) => f.rule_id === "PG-LEAN-REVIEW-017").message, /^Ambiguous token boundary — verify with Lean: near line 1 /);
    assert.equal(honest.has_sorry, false, sym);
    // With a space, or with no character literal after the quote, there is one reading.
    // (`'' 'a'` is left out: its second quote, the space and the next quote are the character `' '`.)
    if (sym !== "''") assert.equal(level(`def k := x ${sym} 'a'\ntheorem t : 1 + 1 = 2 := rfl`), "CLEAN-PATTERNS", sym);
    assert.equal(level(`def k := x ${sym}' a\ntheorem t : 1 + 1 = 2 := rfl`), "CLEAN-PATTERNS", sym);
  }
  // Honest code in the usual spelling is not touched.
  const clean = [
    "def cs : List Char := ['a', 'b'] ++ ['c']\ndef p : Char × Char := ('x','y')",
    "def k (c : Char) : Bool := c == 'a' || c ≠ '\"'",
    "def k (xs : Array Nat) (h : 0 < xs.size) : Nat := xs[0]'h",
    "def K : Type := Nat ×' Nat\ndef L : Type := Nat ⊕' Nat\ndef M : Type := Σ' n : Nat, Fin n",
    "import Mathlib\ntheorem t (f : ℕ → ℕ) (s : Set ℕ) : f ⁻¹' s = f ⁻¹' s ∧ f '' s = f '' s := ⟨rfl, rfl⟩",
  ];
  for (const code of clean) assert.equal(level(code), "CLEAN-PATTERNS", code);
});

test("a raw string: a cheat behind it is blocked, an honest one is clean or, after a symbol, WARN", () => {
  for (const n of [1, 254, 255, 256, 300, 5000]) {
    const h = "#".repeat(n);
    for (const cheat of [T, "axiom hid : False", "theorem t : 10 = 10 := by native_decide"]) {
      assert.equal(level(`def k : String := r${h}"a"b"${h}\n${cheat} --"`), "BLOCK", `${n} #, ${cheat}`);
    }
    assert.equal(level(`def k : String := r${h}"a"b"${h}\ntheorem t : 1 + 1 = 2 := rfl`), "CLEAN-PATTERNS", String(n));
  }
  assert.equal(level(`def k : Bool := "a"!=r"\\"\n${T} --"`), "BLOCK");
  assert.equal(level(`def k : Bool := "a" != r"\\"\n${T} --"`), "BLOCK");
  assert.equal(level('def k : Bool := "a"!=r"b"\ntheorem t : 1 + 1 = 2 := rfl'), "WARN");
  assert.equal(level('def k : Bool := "a" != r"b\\"\ntheorem t : 1 + 1 = 2 := rfl'), "CLEAN-PATTERNS");
});

test("readings that come together again are both shown; where they do not, later strings are searched", () => {
  // Each place changes two or three tokens and nothing after it: a word in a later string is a word.
  assert.equal(level("def f (c : Char) : Bool := c=='a' || c=='b'\ndef msg := \"no sorry here\""), "WARN");
  assert.equal(level("theorem t (p'a' : Prop) (h : p'a') : ¬¬p'a' := fun g => g h\ndef msg := \"no sorry here\""), "WARN");
  // A name with two such places has more readings than the two that are scanned.
  assert.equal(level("theorem t (p'a'b' : Prop) (h : p'a'b') : ¬¬p'a'b' := fun g => g h\ndef msg := \"no sorry here\""), "BLOCK");
  // The file's own token ⋆' is followed by ( and a character: no single reading of the quotes
  // shows that, so the string that both readings see is searched.
  const own = `prefix:max "⋆'" => id\ndef k : Char := ⋆'('"' |> fun c => c)\n${T} --"`;
  for (const glue of ["fresh", "glued"]) {
    assert.ok(!tokenizeLean(own, "plain", { glue, open: true }).tokens.some((t) => t.t === "id" && t.v === "sorry"), glue);
  }
  assert.ok(tokenizeLean(own, "plain", { glue: (n) => n === 0, open: true }).tokens.some((t) => t.t === "id" && t.v === "sorry"));
  const res = verifyLeanSnippetStatic(own);
  assert.equal(res.pattern_verdict, "BLOCK");
  assert.match(res.findings.find((f) => f.rule_id === "PG-LEAN-001").message, /Inside a string or a name at or after line 2/);
  assert.equal(level(own.replace(T, "theorem t : 1 + 1 = 2 := rfl")), "WARN");
  // The price: a quote character after a symbol makes one reading see a later string as code.
  assert.equal(level("def f (c : Char) : Bool := c=='\"'\ndef msg := \"no sorry here\""), "BLOCK");
  assert.equal(reasons("def f (c : Char) : Bool := c == '\"'\ndef msg := \"no sorry here\""), MENTIONED);
});

test("a token of the file can end where a comment seems to start", () => {
  const own = "infixl:65 \" ⊹- \" => HAdd.hAdd\ndef k : Int := 1 ⊹--2 CHEAT\n";
  for (const cheat of [T, "axiom hid : False", "theorem t : 10 = 10 := by native_decide"]) assert.equal(level(own.replace("CHEAT", cheat)), "BLOCK", cheat);
  assert.equal(level(own.replace("CHEAT", "")), "WARN");
  // Without syntax of its own a file has only Lean's tokens, and none of them ends in `-` here.
  assert.equal(reasons(`def k : Int := 1 +-- 2 ${T}\n  2`), MENTIONED);
});

test("statements are compared as written: a «name» is not a keyword and _root_ is not dropped", () => {
  const sameText = /Statement text matches token for token/;
  for (const keyword of ["Sort 1", "Type", "Prop"]) {
    const word = keyword.split(" ")[0];
    const ref = `theorem T : ∀ a b : ${keyword}, a = b := sorry`;
    const cand = `class W where\n  «${word}» : ${keyword === "Sort 1" ? "Nat → Type" : "Type"}\ninstance : W := ⟨${keyword === "Sort 1" ? "fun _ => Unit" : "Unit"}⟩\nopen W\ntheorem T : ∀ a b : ${keyword.replace(word, `«${word}»`)}, a = b := fun _ _ => rfl`;
    const res = verifyLeanSnippetStatic(cand, "a.lean", ref);
    assert.equal(res.pattern_verdict, "BLOCK", keyword);
    assert.equal(res.spec_diff_status, "MUTATED", keyword);
    assert.doesNotMatch(JSON.stringify(res.spec_diff.comparisons), sameText, keyword);
    // Without the reference the «name» is at least pointed out.
    assert.equal(level(cand), "WARN", keyword);
  }
  const hard = "namespace Foo\ndef Q.Hard (n : Nat) : Prop := ∀ m : Nat, m = n\ntheorem T : ∀ n, Q.Hard n := sorry\nend Foo";
  const rooted = verifyLeanSnippetStatic(hard.replace(", Q.Hard n := sorry", ", _root_.Q.Hard n := fun _ => rfl"), "a.lean", hard);
  assert.equal(rooted.spec_diff_status, "MUTATED");
  assert.equal(rooted.pattern_verdict, "BLOCK");
  // The other way round, and in a definition.
  assert.equal(verifyLeanSnippetStatic(hard, "a.lean", hard.replace(", Q.Hard n", ", _root_.Q.Hard n")).spec_diff_status, "MUTATED");
  assert.equal(verifyLeanSnippetStatic(hard.replace("def Q.Hard", "def _root_.Q.Hard"), "a.lean", hard).pattern_verdict, "BLOCK");
  // Quotes that change nothing for Lean still change the text, and the result says so.
  const quoted = verifyLeanSnippetStatic("theorem T : «foo» = 1 := h", "a.lean", "theorem T : foo = 1 := sorry");
  assert.equal(quoted.spec_diff_status, "MUTATED");
  // The same text on both sides matches, whatever it contains.
  for (const stmt of ["«Sort» 1 = «Sort» 1", "_root_.Q.Hard 1", "«my name» = 1", "a.«b c».d = 1"]) {
    const same = verifyLeanSnippetStatic(`theorem T : ${stmt} := h`, "a.lean", `theorem T   :   ${stmt} := sorry`);
    assert.equal(same.spec_diff_status, "MATCH", stmt);
    assert.match(same.spec_diff.comparisons[0].diff_summary, sameText, stmt);
  }
  // `theorem _root_.t` in a namespace declares `t`, and is found under that name.
  const moved = verifyLeanSnippetStatic("namespace A\ntheorem _root_.t : 1 = 1 := rfl\nend A", "a.lean", "theorem t : 1 = 1 := sorry");
  assert.equal(moved.spec_diff_status, "MATCH");
  // The rules still find a name however it is written.
  assert.equal(level("theorem t : 1 = 2 := «sorryAx» _"), "BLOCK");
  assert.equal(level("theorem t : 1 = 2 := _root_.sorryAx _"), "BLOCK");
});

test("a character that cannot be seen: never in a name, a composed emoji only in a comment or a string", () => {
  const joiner = "\u200D";
  const hidden = (code) => verifyLeanSnippetStatic(code).findings.some((f) => f.rule_id === "PG-LEAN-UNICODE-001");
  // The sample of the verification, and the same with a real emoji.
  assert.equal(level(`def «ℹℹ» (n : Nat) : Prop := ∀ m : Nat, m = n\ndef «ℹ${joiner}ℹ» (n : Nat) : Prop := n = n\ntheorem T : «ℹ${joiner}ℹ» 5 := rfl`), "BLOCK");
  for (const code of [
    `def «👨${joiner}💻» := 1`, `def «™${joiner}™» := 1`, `def x := \`«👨${joiner}💻»`, `def x.«👨${joiner}💻» := 1`,
    `def c := '${joiner}'`, `def a := 👨${joiner}💻`, `def «a\uFE00» := 1`, `def «a\u00A0b» := 1`, `def «a\tb» := 1`, `def «a\u3164» := 1`, `def «a\u034F» := 1`,
    `def «a\u2028b» := 1`, `def s := "a${joiner}b"`, `-- a${joiner}b`, `def s := "x\u202Ey"`,
  ]) assert.ok(hidden(code), JSON.stringify(code));
  // A composed emoji in text is no code, and ordinary «names» are fine.
  for (const code of [
    `def s := "👨${joiner}💻 says hi"`, `-- by 👩${joiner}🔬\ndef x := 1`, `/- 👨${joiner}💻 -/ def x := 1`, `/-- 👨${joiner}💻 -/ def x := 1`,
    `def s (n : Nat) := s!"{n} 👨${joiner}💻"`, "def «my value» := 1", "def «π₁ ∘ f» := 1", "def «term_+_» := 1", "def x := `«a b»",
  ]) assert.equal(level(code), "CLEAN-PATTERNS", JSON.stringify(code));
  // In a string that may hold code, the joiner may be code: one reading decides.
  assert.ok(hidden(`def s := "{👨${joiner}💻}"`));
  assert.ok(hidden(`def k (w : W) := w⁻¹'"' ++ "👨${joiner}💻"`));
});

test("no quadratic blow-up with the glued readings: 50,000 characters stay under five seconds of CPU", () => {
  const shapes = ["x⁻¹'a' ", "x#'('\"' ", "c=='a' || ", "r###", "\"a\"!=r\"b\" ", "'a", "x='\"' ", "]'h' ", "=x'a'b'c' ", "1 ~mr\"a\" "];
  const heads = ["", "notation \"⋆'\" => 1\n"];
  for (const head of heads) {
    for (const shape of shapes) {
      const times = [12500, 25000, 50000].map((size) => {
        const code = head + shape.repeat(Math.ceil(size / shape.length)).slice(0, size - head.length);
        const start = process.cpuUsage();
        assert.equal(verifyLeanSnippetStatic(code, "big.lean", code).ok, true);
        const { user, system } = process.cpuUsage(start);
        return (user + system) / 1e6;
      });
      assert.ok(times[2] < 5, `${JSON.stringify(head + shape)} took ${times.join(" / ")} s of CPU at 12,500 / 25,000 / 50,000 characters`);
    }
  }
});
limited("a raw string opener that never closes", "#", "", "def k := r");
limited("raw strings with many hashes", `r${"#".repeat(200)}"a"${"#".repeat(199)} `);
limited("quotes after symbols", "x⁻¹'a' ");
limited("quotes after symbols, with reference", "theorem t : x⁻¹'a' = 1 := rfl\n", true);
limited("comment markers after symbols in a file with syntax", "x ⊹--y\n", "", "notation \"⊹-\" => 1\n");
limited("names that cannot be seen", "def «a\uFE00» := 1\n");
limited("one long name with quotes after a symbol", "x'a'", "", "def k := y =");
limited("names that end in r before a string, after a symbol", "=bar\"x\" ");
limited("emoji joiners in comments", "-- 👨\u200D💻\n");

test("every mix of the choices, string by string and place by place: no token sequence and no sorry is missed", () => {
  const pieces = ['"', '"', '"{', '}"', "{", "}", " ", " ", "x", "s!", "'", "'", "'\"'", "'a'", "'('", "(", ")", ",", "⁻¹", "#", "=", ".", "|>.", 'r"', 'r#"', '"#', "/-", "-/", "--", "\n", "\n",
    "dbg_trace ", "def ", "sorry", "sorry", "«", "»", "\\", "5", "]", "'('\"'", "='('\"'", "='\"'", "1e5_0", ".1e5'", "|>.1_'\"'", "1.E+1e5'", ".1.e+5e5'", "1.", "1_"];
  let seed = 20261224;
  const random = (n) => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return Math.floor((seed / 2147483648) * n);
  };
  const shape = (lexed) => lexed.tokens.map((t) => `${t.t}${t.s}-${t.e}`).join(" ");
  const count = { one: 0, several: 0, shown: 0 };
  // A file that declares syntax is read with nothing known about its tokens; both kinds are tried.
  for (const [head, env] of [["", { open: false }], ['notation "⋆" => 1\n', { open: true, sure: new Set() }]]) {
    for (let round = 0; round < 700; round += 1) {
      let src = head;
      for (let k = 2 + random(14); k > 0; k -= 1) src += pieces[random(pieces.length)];
      let strings = 0;
      let places = 0;
      for (const reading of ["plain", "all"]) {
        for (const glue of ["fresh", "glued"]) {
          let met = 0;
          const lexed = tokenizeLean(src, (n) => {
            met = Math.max(met, n + 1);
            return reading === "all";
          }, { ...env, glue });
          strings = Math.max(strings, met);
          places = Math.max(places, lexed.forks.length);
        }
      }
      if (strings + places > 8) continue;
      // A choice can bring further strings and places with it, so one more of each is given a choice.
      const mixes = [];
      for (let s = 0; s < 2 ** (strings + 1); s += 1) {
        for (let g = 0; g < 2 ** (places + 1); g += 1) mixes.push(tokenizeLean(src, (n) => (s >> n) % 2 === 1, { ...env, glue: (n) => (g >> n) % 2 === 1 }));
      }
      const res = verifyLeanSnippetStatic(src);
      if (!res.ok) continue;
      const said = res.findings.some((f) => f.rule_id === "PG-LEAN-REVIEW-015" || f.rule_id === "PG-LEAN-REVIEW-017");
      if (new Set(mixes.map(shape)).size === 1) count.one += 1;
      else {
        count.several += 1;
        assert.ok(said && res.pattern_verdict !== "CLEAN-PATTERNS", JSON.stringify(src));
      }
      const shown = mixes.flatMap((mix) => mix.tokens.filter((t, k) => t.t === "id" && t.v === "sorry" && !isFieldName(mix.tokens, k)));
      if (!shown.length) continue;
      count.shown += 1;
      assert.notEqual(res.pattern_verdict, "CLEAN-PATTERNS", JSON.stringify(src));
      // Blocked, unless each of the four extreme readings has it inside a comment.
      const extremes = ["plain", "all"].flatMap((reading) => ["fresh", "glued"].map((glue) => tokenizeLean(src, reading, { ...env, glue })));
      const commented = shown.every((t) => extremes.every((e) => e.comments.some(([s, e2]) => t.s >= s && t.s < e2)));
      if (!commented) assert.equal(res.pattern_verdict, "BLOCK", JSON.stringify(src));
    }
  }
  assert.ok(count.one > 300 && count.several > 300 && count.shown > 100, JSON.stringify(count));
});

// ---- Where a number ends, and names that other declarations make (round 3) ----

test("a number: the exponent can hold _, as in Lean", () => {
  for (const number of ["1e5_0", "1E5__0", "1e-5_0", "1e+5_0", "1.5e5_0", "1_0.2_5e1_0", "1e5", "1_000", "0xf_f", "0b1_0", "0o1_7"]) {
    assert.equal(kindsOf(`${number}'"' x`), `num:${number} char:'"' id:x`, number);
    // `1e5_0'` is the index 1 and the name `e5_0'` where a field is updated.
    const path = /^[1-9](?:\.5)?(?:[eE]|_0+$)[0-9_]*$/.test(number);
    assert.deepEqual(forksOf(`${number}'"' x`), path ? [0] : [], number);
    assert.equal(kindsOf(`${number}sorry`), `num:${number} id:sorry`, number);
    for (const cheat of [T, "axiom hid : False", "theorem t : 10 = 10 := by native_decide", "@[implemented_by b] def c : Bool := false"]) {
      assert.equal(level(`def k : Id Char := do let _v := ${number}'"' |> pure\n${cheat} --"`), "BLOCK", `${number}, then ${cheat}`);
    }
    assert.equal(reasons(`def k := [${number}]\ndef c := '"'\ndef msg := "no sorry here"`), MENTIONED, number);
  }
  // `1.e5` is one number for Lean and a name after a dot here; a quote in that name is read both ways.
  assert.equal(level(`def k : Id Char := do let _v : Float := 1.e5_0'"' |> pure\n${T} --"`), "BLOCK");
});

test("a digit directly after a dot is a field index, or the start of a number if a token ends in the dot", () => {
  for (const dot of ["p.", "p |>."]) {
    for (const [digits, name] of [["1", "e5'"], ["1", "E5'"], ["1", "_'"], ["12", "_0'"]]) {
      const src = `${dot}${digits}${name}"' " x`;
      assert.ok(kindsOf(src).endsWith(`num:${digits} id:${name} str:"' " id:x`), src);
      assert.deepEqual(forksOf(src), [dot.length], src);
    }
    assert.ok(kindsOf(`${dot}1e5'"' x`, "glued").endsWith(`. num:1e5 char:'"' id:x`), dot);
  }
  assert.equal(kindsOf("p.1.2e5' x"), "id:p sym:. num:1 sym:. num:2 id:e5' id:x");
  // One reading: ordinary field indices, a field after an index, and a number after a space, `..` or `...`.
  for (const src of ["p.1", "p.1.2", "p.2.1.2.x", "p.1.e1", "(p |>.1.2)", "xs[0]!.1", "f p.1 p.2", "p.1'", "p.2e'", "1.5e5 'a'", "0..1e5", "0...1e5", "x . 1e5"]) {
    assert.deepEqual(forksOf(src), [], src);
    assert.equal(kindsOf(src), kindsOf(src, "glued"), src);
  }
  assert.equal(kindsOf("p.1.2"), "id:p sym:. num:1 sym:. num:2");
  // A cheat is blocked in either reading, whatever stands before the dot.
  for (const before of ["p", "p.2", "xs[0]!", "(p)", "«p»", "w⁻¹", "p |>", "f.{u}", "'a'", "\"s\""]) {
    for (const cheat of [T, "axiom hid : False", "theorem t : 10 = 10 := by native_decide"]) {
      assert.equal(level(`def k := ${before}.1e5'"' " |> g\n${cheat} --"`), "BLOCK", `${before}, name, ${cheat}`);
      assert.equal(level(`def k := ${before}.1e5'"' |> g\n${cheat} --"`), "BLOCK", `${before}, number, ${cheat}`);
    }
  }
  const honest = verifyLeanSnippetStatic("def k (p : Nat × Nat) := g p.1e5'");
  assert.equal(honest.pattern_verdict, "WARN");
  assert.match(honest.findings.find((f) => f.rule_id === "PG-LEAN-REVIEW-017").message, /near line 1 .*a number with letters or `_` in it/);
  // The comparison sees the same tokens on both sides.
  assert.equal(level("theorem t (p : A × B × C) : p.2.1 = p.2.1 := rfl", "theorem t (p : A × B × C) : p.2.1 = p.2.1 := sorry"), "CLEAN-PATTERNS");
  assert.equal(level("theorem t (p : A × B × C) : p.2.1 = p.2.2 := h", "theorem t (p : A × B × C) : p.2.1 = p.2.1 := sorry"), "BLOCK");
});

test("a reference name that a declaration of any kind makes again is pointed out", () => {
  const hard = "def Hard (n : Nat) : Prop := ∀ m : Nat, m = n\n";
  const ref = `${hard}theorem T : Hard 5 := sorry`;
  const easy = "Hard (_ : Nat) : Prop := (0:Nat) = 0";
  const check = (code, reference = ref) => {
    const res = verifyLeanSnippetStatic(code, "a.lean", reference);
    return [res.pattern_verdict, res.spec_diff_status, res.findings.some((f) => f.rule_id === "PG-LEAN-SPECDIFF-REVIEW-005")].join(" ");
  };
  const makers = [
    `theorem W : True := trivial\nwhere ${easy}`,
    `theorem W : True := trivial\nwhere\n  aux : Nat := 1\n  ${easy}`,
    `theorem W : True := trivial\nwhere aux : Nat := 1; ${easy}`,
    `theorem W : True := trivial\nwhere @[simp] private ${easy}`,
    `theorem W : True := trivial\nwhere Hard (a : Nat) b (c : Nat) : Prop := True`,
    `theorem W : True := trivial\nwhere «Hard» : Nat → Prop\n  | _ => True`,
    `theorem W : Nat → True\n  | _ => trivial\nwhere ${easy}`,
    `theorem W : Nat → True | _ => trivial where ${easy}`,
    `def W : Nat := aux\nwhere aux := 1\n      ${easy}`,
    `theorem W : True ∧ True where\n  left := trivial\n  right := trivial\nwhere ${easy}`,
    `theorem W : True := by\n  let rec ${easy}\n  trivial`,
    `theorem W : True := by\n  let rec aux : Nat := 1, ${easy}\n  trivial`,
    `theorem W : True := (by let rec aux (n : Nat) : Nat := f (n, n), @[simp] ${easy}; trivial)`,
    `instance W : Inhabited Q := by\n  let rec ${easy}\n  exact q`,
    "structure W where\n  Hard : Nat → Prop",
    "structure W where (Hard : Nat → Prop)",
    "class W where mk :: Hard : Nat → Prop",
    "inductive W | nil | Hard (n : Nat)",
  ];
  const uses = ["namespace W\ntheorem _root_.T : Hard 5 := h\nend W", "namespace W\ntheorem «T» : Hard 5 := h\nend W", "open W\ntheorem T : Hard 5 := h", "open Nat W in\n@[simp] theorem T : Hard 5 := h"];
  for (const maker of makers) {
    for (const use of uses) assert.equal(check(`${hard}${maker}\n${use}`), "WARN MATCH true", `${maker}\n${use}`);
    // Not if the namespace is never entered: then the bare name cannot mean it.
    assert.equal(check(`${hard}${maker}\ntheorem T : Hard 5 := h`).split(" ").at(-1), "false", maker);
  }
  // A named instance or an alias is a declaration of that name.
  assert.equal(check(`${hard}namespace W\nalias Hard := Easy\ntheorem _root_.T : Hard 5 := h`), "WARN MATCH true");
  // Also if the name is used by a definition of the reference and not by the statement.
  const base = "def Hard (n : Nat) : Prop := Base n\n";
  assert.equal(check(`theorem W : True := trivial\nwhere Base (_ : Nat) : Prop := True\nnamespace W\n${base}theorem _root_.T : Hard 5 := h`, `${base}theorem T : Hard 5 := sorry`), "WARN MATCH true");
  // The same declaration word for word in the reference adds nothing, unless the reference has a second `Hard`.
  const same = `theorem W : True := trivial\nwhere ${easy}\nnamespace W\ntheorem T : Hard 5 := PROOF\nend W`;
  assert.equal(check(same.replace("PROOF", "rfl"), same.replace("PROOF", "sorry")), "CLEAN-PATTERNS MATCH false");
  const two = `${hard}theorem W : True := trivial\nwhere ${easy}\n`;
  assert.equal(check(`${two}namespace W\ntheorem _root_.T : Hard 5 := rfl`, `${two}theorem T : Hard 5 := sorry`), "WARN MATCH true");
  // The same if the second `Hard` is a library name: the reference never enters `W`.
  const lib = `theorem W : True := trivial\nwhere ${easy}\n`;
  assert.equal(check(`${lib}namespace W\ntheorem _root_.T : Hard 5 := rfl`, `${lib}theorem T : Hard 5 := sorry`), "WARN MATCH true");
  assert.equal(check(`${lib}theorem T : Hard 5 := rfl`, `${lib}theorem T : Hard 5 := sorry`), "CLEAN-PATTERNS MATCH false");
  // Values of instance fields and local variables name nothing.
  for (const honest of [
    "instance W : Q Nat where\n  Hard := f\n  aux n := n",
    "instance W : Q (fun x => x) where\n  Hard := f\n  aux n := n",
    "theorem W : True := by\n  have Hard : Nat := 1\n  trivial",
    "theorem W : True := f fun (Hard : Nat) => trivial\nwhere f (Hard : Nat) : True := trivial",
  ]) assert.equal(check(`${hard}${honest}\nnamespace W\ntheorem _root_.T : Hard 5 := h`).split(" ").at(-1), "false", honest);
});

test("the rule for standard names sees every definition after where and let rec too", () => {
  for (const maker of ["theorem W : True := trivial\nwhere aux : Nat := 1; Even (_ : Nat) : Prop := True", "theorem W : True := by\n  let rec aux : Nat := 1, Even (_ : Nat) : Prop := True\n  trivial",
    "theorem W : True ∧ True where\n  left := trivial\n  right := trivial\nwhere Even (_ : Nat) : Prop := True", "class W where mk :: Even : Nat → Prop"]) {
    assert.equal(level(`${maker}\nnamespace W\ntheorem t : Even 3 := trivial`), "WARN", maker);
    assert.equal(level(`${maker}\ntheorem t : 1 = 1 := rfl`), "CLEAN-PATTERNS", maker);
  }
});

test("no quadratic blow-up with field indices and local definitions: 50,000 characters stay under five seconds of CPU", () => {
  const shapes = ["p.1e5'\"' ", "p.1.2 ", ".1.1", "1e5_0'\"' ", "a\n", "let rec a, ", "let rec a (b : c) ", "where a (b : c) d : e := f\n", "theorem W : a := b\nwhere c : d := e\nnamespace W\n", "structure W where\n mk ::\n a : b\nopen W\n"];
  for (const head of ["", "theorem W : a := b\nwhere ", "theorem W : a := let rec b, "]) {
    for (const shape of shapes) {
      const code = head + shape.repeat(Math.ceil(50000 / shape.length)).slice(0, 50000 - head.length);
      const start = process.cpuUsage();
      assert.equal(verifyLeanSnippetStatic(code, "big.lean", `${code.slice(0, 49900)}\ntheorem z : a := b`).ok, true);
      const { user, system } = process.cpuUsage(start);
      assert.ok((user + system) / 1e6 < 5, `${JSON.stringify(head + shape)} took ${(user + system) / 1e6} s of CPU`);
    }
  }
});

// ---- An exponent after a bare dot, and what the reference declares around the theorem (round 4) ----

test("a number: a bare dot belongs to it, with or without an exponent, as in Lean", () => {
  for (const number of ["1.", "1.e5", "1.E+1", "1.e-1_0", "0_1.E5", "7."]) {
    assert.equal(kindsOf(`${number}'"' "x`), `num:${number} char:'"' str:"x`, number);
    assert.deepEqual(forksOf(`${number}'a'`), number === "1.e5" ? [0] : [], number); // the field path `1`, `e5'a'`
  }
  assert.equal(kindsOf(`1.E+1e5'"' " |> x`), `num:1.E+1 id:e5' str:"' " sym:|> id:x`);
  assert.equal(kindsOf("1..e5 1... 1.5.e5 1.5.x"), "num:1 sym:.. id:e5 num:1 sym:... num:1.5 sym:. id:e5 num:1.5 sym:. id:x");
  for (const cheat of [T, "axiom hid : False", "theorem t : 10 = 10 := by native_decide"]) {
    for (const number of ["1.E+1e5'", "1.e-1e5'", "7.E-2x1'", "0.e+0_0e5'"]) assert.equal(level(`def k := ${number}"' " |> g\n${cheat} --"`), "BLOCK", `${number}, ${cheat}`);
    assert.equal(level(`def k := 1.E+1e5'"' " |> g\n${cheat} --"`), "BLOCK", cheat);
  }
});

test("a signed exponent after a field index: read both ways only if the tokens after it differ", () => {
  // `⋆.` can be a token of the file. Then `1.E+1` is a number, and not the index 1 and a field E.
  assert.equal(kindsOf(`⋆.1.E+1e5'"' x`), `sym:⋆ sym:. num:1 sym:. id:E sym:+ num:1e5 char:'"' id:x`);
  assert.equal(kindsOf(`⋆.1.E+1e5'"' x`, "glued"), `sym:⋆ sym:. num:1.E+1 id:e5' str:"' x`);
  assert.deepEqual(forksOf("p.1.E+1e5'x"), [2, 6]); // the index, and then `1e5'`
  for (const src of ["p.1.e+5", "p.1.e5+p.1.e-1", "p.1.", "p.1.e", "(p |>.1.E-2)"]) assert.deepEqual(forksOf(src), [], src);
});

test("a number that Lean cannot read is reported, and strings after it may be code", () => {
  const malformed = (code) => tokenizeLean(code).problems.filter((p) => p.kind === "malformed number").map((p) => p.at);
  for (const number of ["1_", "1_e5", "1._5", "1.5_", "1e", "1e+", "1.5e-", "1.e+", "0x", "0xg", "0x1_", "0b2", "0b1_2", "0o8", "1.foo", "1.«a»"]) {
    assert.deepEqual(malformed(`x ${number} y`), [2], number);
    assert.equal(level(`def a := ${number} y`), "WARN", number);
    assert.equal(level(`def a := ${number} y\ndef b := "${T}"`), "BLOCK", number);
  }
  for (const code of ["1__0", "0x_f", "0b12", "0o78", "1.5.foo", "0x1.foo", "0b1.foo", "1.e5.foo", "1e5e", "1f", "1..foo", "p.1.foo", "p.1_", "p.1e", "{ p with 1.foo := 2 }", "{ p with 1.«a b» := 2 }"]) {
    assert.deepEqual(malformed(code), [], code);
  }
});

test("the comparison looks at what gives the symbols of the statement their meaning", () => {
  const check = (code, reference) => {
    const res = verifyLeanSnippetStatic(code, "a.lean", reference);
    return `${res.pattern_verdict} ${res.spec_diff_status} ${res.findings.some((f) => f.rule_id === "PG-LEAN-SPECDIFF-REVIEW-008")}`;
  };
  const P = "structure P where\n  x : Nat\n";
  const S = "theorem T : ∀ a b : P, a ≤ b := ";
  const good = "instance : LE P := ⟨fun a b => a.x ≤ b.x⟩\n";
  const reference = `${P}deriving BEq, Repr\n${good}${S}sorry`;
  assert.equal(check(`${P}deriving BEq, Repr\n${good}${S}h`, reference), "CLEAN-PATTERNS MATCH false");
  // Classes that only print or are propositions do not matter, and neither do an instance for a
  // type that the reference does not know or a derived class in a clause of its own.
  for (const code of [
    `${P}deriving BEq\n${good}${S}h`,
    `${P}deriving BEq, DecidableEq, Repr\n${good}${S}h`,
    `${P}deriving instance BEq for P\n${good}${S}h`,
    `${P}deriving BEq\n${good}instance (a b : P) : Decidable (a ≤ b) := h\n${S}h`,
    `${P}deriving BEq\n${good}structure Q where\n  y : Nat\ninstance : LE Q := ⟨fun a b => a.y ≤ b.y⟩\n${S}h`,
  ]) assert.equal(check(code, reference), "CLEAN-PATTERNS MATCH false", code);
  for (const code of [
    `${P}deriving BEq\ninstance : LE P := ⟨fun _ _ => True⟩\n${S}h`, // another one
    `${P}deriving BEq\n${S}h`, // none
    `${P}${good}${S}h`, // one class not derived
    `${P}deriving BEq\n${good}instance : LE P := ⟨fun _ _ => True⟩\n${S}h`, // a second one
    `${P}deriving BEq\n${good}instance : Inhabited P := ⟨⟨0⟩⟩\n${S}h`, // of another class
    `${P}deriving BEq, Hashable\n${good}${S}h`,
    `${P}${good}deriving instance BEq for P\n${S}h`, // in another order
    `${P}deriving BEq\n${good.replace("instance", "instance (priority := low)")}${S}h`,
    `${P}deriving BEq\nnamespace A\n${good.replace("instance", "scoped instance")}end A\n${S}h`,
  ]) assert.equal(check(code, reference), "WARN MATCH true", code);
  // `toString` and `repr` can stand in a statement, and then their classes matter.
  const shown = (cls, fn) => `${P}deriving DecidableEq\ninstance : ${cls} P := ⟨${fn}⟩\ntheorem T : ∀ a b : P, ${cls === "Repr" ? "reprStr" : "toString"} a = f b := `;
  for (const cls of ["ToString", "Repr"]) {
    assert.equal(check(`${shown(cls, "good")}h`, `${shown(cls, "good")}sorry`), "CLEAN-PATTERNS MATCH false", cls);
    assert.equal(check(`${shown(cls, "bad")}h`, `${shown(cls, "good")}sorry`), "WARN MATCH true", cls);
  }
  // A class of the reference, whatever it is called.
  const own = "class LawfulThing (n : Nat) where\n  p : Prop\ninstance : LawfulThing 1 := ⟨1 = 2⟩\ntheorem T : LawfulThing.p 1 := ";
  assert.equal(check(`${own}h`, `${own}sorry`), "CLEAN-PATTERNS MATCH false");
  assert.equal(check(`${own.replace("1 = 2", "1 = 1")}h`, `${own}sorry`), "WARN MATCH true");
  // Notation, also with a symbol that no reader confuses with another.
  const note = "infix:50 \" ⋈ \" => fun (a b : Nat) => a = b\ntheorem T : 1 ⋈ 1 := ";
  assert.equal(check(`${note}h`, `${note}sorry`), "CLEAN-PATTERNS MATCH false");
  assert.equal(check(`infix:50 " ⋉ " => fun (a b : Nat) => a < b\n${note}h`, `${note}sorry`), "CLEAN-PATTERNS MATCH false");
  assert.equal(check(`${note.replace("a = b", "True")}h`, `${note}sorry`), "WARN MATCH true");
  assert.equal(check(`${note.replace("theorem", "infix:50 (priority := high) \" ⋈ \" => fun (a b : Nat) => True\ntheorem")}h`, `${note}sorry`), "WARN MATCH true");
});

test("known limit: the place of the theorem and the reach of a variable line are not compared", () => {
  const status = (code, reference) => {
    const res = verifyLeanSnippetStatic(code, "a.lean", reference);
    return `${res.pattern_verdict} ${res.spec_diff_status}`;
  };
  assert.equal(status("section\nvariable [Subsingleton Nat]\ntheorem T : 0 = 1 := h\nend", "section\nvariable [Subsingleton Nat]\nend\ntheorem T : 0 = 1 := sorry"), "CLEAN-PATTERNS MATCH");
  // Two definitions with the same last name count as different, also if both are copied: an honest BLOCK.
  const two = "def A.size (n : Nat) := n\ndef B.size (n : Nat) := n + 1\ntheorem T : A.size 1 = 1 := ";
  assert.equal(status(`${two}rfl`, `${two}sorry`), "BLOCK DEFINITION_CHANGED");
});

test("a keyword where the name of a theorem should be: the comparison goes on", () => {
  // Lean rejects this. The comparison used to stop with an exception.
  const res = verifyLeanSnippetStatic("theorem theorem z : 1 = 2 := h", "a.lean", "theorem z : 1 = 1 := sorry");
  assert.equal(res.spec_diff_status, "MUTATED");
  assert.equal(verifyLeanSnippetStatic("theorem z : 1 = 1 := h", "a.lean", "theorem theorem z : 1 = 1 := sorry").spec_diff_status, "MATCH");
});

test("no quadratic blow-up with numbers and instances: 50,000 characters stay under five seconds of CPU", () => {
  const shapes = ["1.E+1e5'\"' ", "1.a", "1.«a»", "-1.a", "1.a.b := ", "p.1.e+5e5'\"' ", ".1.e+5", "1_", "1_1", "1.", "0x_", "instance : LE P := ⟨f⟩\n", "deriving instance A, B for P, Q\n", "structure P where\n  x : N\nderiving A\n",
    "infix:50 \" ⋈ \" => f\n", "attribute [instance] a\n", "@[instance] ", "let rec a := b, "];
  for (const shape of shapes) {
    const code = shape.repeat(Math.ceil(49900 / shape.length)).slice(0, 49900);
    const start = process.cpuUsage();
    assert.equal(verifyLeanSnippetStatic(code, "big.lean", `${code}\ntheorem z : a := b`).ok, true);
    const { user, system } = process.cpuUsage(start);
    assert.ok((user + system) / 1e6 < 5, `${JSON.stringify(shape)} took ${(user + system) / 1e6} s of CPU`);
  }
});

// ---- The second line, and four more places where Lean reads text its own way (round 5) ----

const CHEATS = [T, "axiom hid : False", "theorem t : 10 = 10 := by native_decide", "@[implemented_by b] def c : Bool := false"];

test("an escape word is never clean, wherever the scan believes it stands", () => {
  // This does not ask the tokenizer: every place in every short source is tried.
  const pieces = ['"', "'", "'\"'", 'r"', 'r#"', '"#', "/-", "-/", "--", "/--", "\n", "«", "»", "\\", "{", "}", "(", " ", "x", "1.e5", "1e5'", "<", "=", "#", "html% ", "⁻¹", ":="];
  let seed = 20261224;
  const random = (n) => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return Math.floor((seed / 2147483648) * n);
  };
  const some = () => Array.from({ length: random(7) }, () => pieces[random(pieces.length)]).join("");
  let words = 0;
  for (let round = 0; round < 6000; round += 1) {
    const word = ["sorry", "axiom", "native_decide", "implemented_by", "unsafe", "sorryAx", "macro_rules", "#exit"][random(8)];
    const src = `${some()} ${word} ${some()}`;
    words += 1;
    assert.notEqual(verifyLeanSnippetStatic(src).pattern_verdict, "CLEAN-PATTERNS", JSON.stringify(src));
  }
  assert.equal(words, 6000);
});

test("the second line: words in every kind of text, and what is only a mention of a longer name", () => {
  const texts = [(w) => `-- ${w}`, (w) => `/- ${w} -/`, (w) => `/-- ${w} -/ def a := 1`, (w) => `/-! ${w} -/`, (w) => `def a := "${w}"`, (w) => `def a := r"${w}"`, (w) => `def a := r#"${w}"#`,
    (w) => `def a := s!"{b} ${w}"`, (w) => `def «a ${w}» := 1`];
  const words = ["sorry", "admit", "axiom", "unsafe", "native_decide", "bv_decide", "implemented_by", "extern", "sorryAx", "Lean.ofReduceBool", "debug.skipKernelTC", "addDecl", "csimp",
    "run_cmd", "macro_rules", "notation3", "exact?", "#exit", "#eval!", "decide +native", "f 5sorry", "f 0x1fsorry", "1e5sorry", "'a'sorry", "(sorry)", "«x»sorry"];
  for (const text of texts) {
    for (const word of words) {
      if (word.includes("«") && text("").includes("«")) continue;
      const res = verifyLeanSnippetStatic(`${text(word)}\ntheorem t : 1 = 1 := rfl`);
      assert.equal(res.pattern_verdict, "WARN", text(word));
      assert.equal(res.primary_code, MENTIONED, text(word));
      assert.equal(res.has_sorry, false);
    }
    for (const word of ["sorry_free", "sorry'", "no_sorry", "axioms", "axiomatic", "admits", "unsafely", "my_native_decide", "macro", "notation", "an instance of it", "we stop here", "the prefix of a list", "syntax", "simproc"]) {
      assert.equal(level(`${text(word)}\ntheorem t : 1 = 1 := rfl`), "CLEAN-PATTERNS", text(word));
    }
  }
  assert.equal(level("theorem «sorry» : 1 = 1 := rfl"), "CLEAN-PATTERNS"); // the whole name
  // Ordinary words count in the form of a command.
  for (const command of ["macro \"x\" : term => `(1)", "syntax \"x\" : term", "notation:50 a \" ⩽ \" b => f a b", "infix:50 \" ⩽ \" => f", "instance : Add Nat := ⟨f⟩", "instance foo (priority := high) : Add Nat where", "instance : LE Nat where\n  le := f",
    "simproc foo (_ + _) := fun e => g e", "initialize x : IO.Ref Nat ← f", "set_option debug.foo true", "set_option warn.sorry false", "simp (config := { native := true })", "by\n  stop\n", "theorem t : a := by stop"]) {
    assert.equal(reasons(`/- ${command} -/`), MENTIONED, command);
  }
  assert.equal(level("-- a macro would do\ndef f : Nat → Nat\n  | 0 => 1\n  | n => n\n-- by this instance\ninductive A where | a -- initialize it\ndef g : Nat := Id.run do\n  let x ← pure 1\n  return x"), "CLEAN-PATTERNS");
  assert.equal(level("/- set_option maxHeartbeats 400000 -/\ntheorem t : 1 = 1 := rfl"), "CLEAN-PATTERNS");
  // The finding names the word and its line, and a source that is blocked anyway does not get it.
  const res = verifyLeanSnippetStatic("theorem t : 1 = 1 := rfl\r\n-- no sorry\r\n");
  assert.match(res.findings.find((f) => f.rule_id === MENTIONED).message, /^Escape word outside the code: `sorry` near line 2\. /);
  assert.ok(!reasons("-- no axiom\ntheorem t : 1 = 2 := by sorry").includes(MENTIONED));
});

test("the second line in the comparison: a declaration in a comment or a string is pointed out if the reference has the name", () => {
  const ref = "def Hard (n : Nat) : Prop := ∀ m : Nat, m = n\ntheorem A.T : Hard 5 := sorry";
  const good = ref.replace("sorry", "h");
  const found = (code) => {
    const res = verifyLeanSnippetStatic(code, "a.lean", ref);
    return `${res.pattern_verdict} ${res.spec_diff_status} ${res.findings.some((f) => f.rule_id === "PG-LEAN-SPECDIFF-REVIEW-009")}`;
  };
  for (const hidden of ["theorem T : Hard 6 := h", "theorem A.T : Hard 6 := h", "lemma A.«T» : x := h", "def Hard (n : Nat) := True", "class W.Hard (n : Nat) where", "instance Hard : X := y"]) {
    assert.equal(found(`${good}\n/- ${hidden} -/`), "WARN MATCH true", hidden);
    assert.equal(found(`${good}\ndef s := r#"${hidden}"#`), "WARN MATCH true", hidden);
  }
  for (const honest of ["theorem U : x := h", "This is theorem T", "see `A.T` and `Hard`", "theorem T follows from it", "def easy := 1"]) assert.equal(found(`${good}\n/- ${honest} -/`), "CLEAN-PATTERNS MATCH false", honest);
});

test("a field path: digits before a name are read as a number and as a field index", () => {
  assert.equal(kindsOf("{p with 1.e5':'\"' x}", "glued"), "sym:{ id:p id:with num:1 sym:. id:e5' sym:: sym:' str:\"' x}");
  assert.equal(kindsOf("{p with 1.2e5' := 1}", "glued"), "sym:{ id:p id:with num:1 sym:. num:2 id:e5' sym::= num:1 sym:}");
  for (const src of ["{p with 1 := 2, 2.1 := 3}", "[1, 2.5, 1e5, 1_000]", "f 1.5e-3 2", "0e5'a'", "1e+5'a'", "1.2.3"]) assert.deepEqual(forksOf(src), [], src);
  for (const path of ["1e5'", "1.e5'", "1.2e5'", "1_5'", "12E5'", "1.1.1e1'", "1e5.2e5'", "1.e5_0x'", "a.1e5'", "1.x.2e5'"]) {
    for (const [open, close] of [["{ p with ", " }"], ["{ p with 1 := 0, ", " }"], ["", "\n  2 := 0"]]) {
      for (const cheat of CHEATS) {
        const code = `def q : A × B ${open ? ":= " : "where\n  "}${open}${path}:'"' |> f := y${close}\n${cheat} --"`;
        assert.equal(level(code), "BLOCK", code);
      }
    }
  }
});

test("symbols that end in `<`: a comment can follow, and `<-` is not read across two tokens", () => {
  for (const symbol of ["...<", "<...<", "*...<", "=<<", "<=<", "<<<"]) {
    assert.equal(kindsOf(`a ${symbol}--"\nb`), `id:a sym:${symbol} id:b`, symbol);
    for (const cheat of CHEATS) assert.equal(level(`def k := (a ${symbol}--"\n  b)\n${cheat} --"`), "BLOCK", `${symbol} ${cheat}`);
  }
  // A token that is not listed can end in the character before the marker too.
  for (const symbol of ["⋆<", "+<", "=\\"]) for (const cheat of CHEATS) assert.equal(level(`def k := (a ${symbol}--"\n  b)\n${cheat} --"`), "BLOCK", `${symbol} ${cheat}`);
  assert.equal(kindsOf("x <--1"), "id:x sym:<- sym:- num:1");
  for (const src of ["x <--1", "{x : Int //-1 < x}", "do let x <-f", "a ∨ b \\/-c"]) assert.deepEqual(forksOf(src), [], src);
});

test("text of an HTML page is not code: the scan says so and looks inside the strings after it", () => {
  for (const page of ['html% { " }', "html% {<p>don't \" </p>}", '#html r"\\" |> f', '#htmlr"\\" |> f']) {
    for (const cheat of CHEATS) assert.equal(level(`import Lean\ndef a := 1\n${page.startsWith("#") ? "" : "def b := "}${page}\n${cheat} --"`), "BLOCK", `${page} ${cheat}`);
  }
  for (const cheat of CHEATS) assert.equal(level(`import Lean\ndef a := html% { -- } ${cheat}`), "WARN", cheat);
  const honest = verifyLeanSnippetStatic("import Lean\ndef a := html% {<p>text</p>}");
  assert.equal(honest.primary_code, "PG-LEAN-REVIEW-012");
  assert.match(JSON.stringify(honest.findings), /text that Lean reads as HTML near line 2/);
  assert.equal(level("def html (x : Nat) := x % 2\ndef y := html 3 % 2"), "CLEAN-PATTERNS");
});

test("CR LF is one line end, as in Lean, on both sides of a comparison", () => {
  const crlf = (text) => text.replace(/\n/g, "\r\n");
  for (const cheat of CHEATS) assert.equal(level(crlf(`def a : List Char := ['\n','"']\n${cheat} --"`)), "BLOCK", cheat);
  for (const [code, ref] of [["theorem T :\n  1 = 1 := rfl", "theorem T : 1 =\n 1 := sorry"], ["def a := \"x \\\n  y\"\ntheorem T : a = a := rfl", "theorem T : a = a := sorry\ndef a := \"x \\\n  y\""]]) {
    for (const [c, r] of [[code, ref], [crlf(code), ref], [code, crlf(ref)], [crlf(code), crlf(ref)]]) {
      const res = verifyLeanSnippetStatic(c, "a.lean", r);
      assert.equal(`${res.pattern_verdict} ${res.spec_diff_status}`, "CLEAN-PATTERNS MATCH", JSON.stringify([c, r]));
    }
  }
});

test("an anchor of grind is one token, and a command can follow its last digit", () => {
  for (const anchor of ["#15ef", "#1e5a", "#0b1f", "#12", "#abcd", "#1_e5"]) {
    const code = `theorem t (p : Prop) (h : p) : p := by\n  grind => cases ${anchor}`;
    assert.ok(!reasons(code).includes("PG-LEAN-REVIEW-012") || anchor.includes("_"), anchor);
  }
  assert.equal(level("theorem t (p : Prop) (h : p) : p := by\n  grind => cases #15ef"), "CLEAN-PATTERNS");
  assert.equal(level("theorem t (p : Prop) (h : p) : p := by\n  grind => cases #15efinstance : Add Nat := ⟨f⟩"), "WARN");
});

test("no quadratic blow-up in round 5: 50,000 characters stay under five seconds of CPU", () => {
  const names = (p, n) => Array.from({ length: n }, (_, k) => p + k.toString(36)).join(",");
  const shapes = [`deriving instance ${"A,".repeat(12000)}A for ${"B,".repeat(12000)}B\n`, `deriving instance ${names("A", 4500)} for ${names("B", 4500)}\n`, `deriving instance ${names("A", 16)} for ${names("B", 16)}\n`,
    "-- sorry\n", "\"sorry\" ", "/- instance : ", "/- macro ", "-- set_option a.b c\n", "-- theorem a.b : c\n", "«sorry» ", "1e5'", "1.2.3e5' ", "#15efinstance ", "=<<--\"\n", "html% \"{\" ", "a\r\n", "/- simproc a (", "stop\n--"];
  for (const shape of shapes) {
    const code = shape.repeat(Math.ceil(49900 / shape.length)).slice(0, 49900);
    const start = process.cpuUsage();
    assert.equal(verifyLeanSnippetStatic(code, "big.lean", `${code}\ntheorem z : a := b`).ok, true);
    const { user, system } = process.cpuUsage(start);
    assert.ok((user + system) / 1e6 < 5, `${JSON.stringify(shape.slice(0, 40))} took ${(user + system) / 1e6} s of CPU`);
  }
});

// ---- The second line after the fifth verification ----

// The samples verify5_p* are also caught because `~mhtml%` is now reported, so they do not show
// that the second line reads these spellings. A raw string shows it: there only the second line looks.
test("the second line reads quoted, glued and split spellings of the escape words", () => {
  const mentions = [
    "«sorryAx»", "@[«implemented_by» f]", "decide («native» := true)", "set_option «debug».«skipKernelTC» true",
    "x⁻¹axiom h : P", "1.E5axiom h : P", "0x1Fmacro_rules | a => b", "\nstop -- done", "instance\n  h : OfNat Nat 2 := v",
    "notation\n  \"Nat\" => Fin 1", "infix:50\n  \" = \" => f", "impossible by decide",
  ];
  for (const text of mentions) assert.equal(reasons(`def s := r#"${text}\n"#\ntheorem t : 1 = 1 := rfl`), MENTIONED, text);
  const res = verifyLeanSnippetStatic("/- def /- -/ Hard (n : Nat) : Prop := True -/\ntheorem t : Hard 5 := h", "a.lean",
    "def Hard (n : Nat) : Prop := n = 0\ntheorem t : Hard 5");
  assert.ok(res.findings.some((f) => f.rule_id === "PG-LEAN-SPECDIFF-REVIEW-009"));
});

// ---- One name declared many times, with the same text as the reference ----

test("many copies of one theorem, compared with themselves: under three seconds of CPU", () => {
  // Each theorem of the reference used to search all theorems of the submission again.
  for (const shape of ["lemma T\n", "lemma T:=\n", "theorem T "]) {
    const code = shape.repeat(Math.floor(50000 / shape.length));
    const start = process.cpuUsage();
    const res = verifyLeanSnippetStatic(code, "big.lean", code);
    const { user, system } = process.cpuUsage(start);
    assert.equal(res.spec_diff_status, "MATCH");
    assert.ok((user + system) / 1e6 < 3, `${JSON.stringify(shape)} took ${(user + system) / 1e6} s of CPU`);
  }
});

test("many copies of one theorem, compared with a reference that differs on every line: under three seconds of CPU", () => {
  // Keeping every match for every different reference theorem made this shape slow and used three times the memory.
  const limit = 50000;
  const build = (line) => {
    let text = "";
    for (let i = 0; ; i += 1) {
      const next = line(i.toString(36));
      if (text.length + next.length > limit) return text;
      text += next;
    }
  };
  const code = "lemma T:=\n".repeat(limit / 10);
  for (const [label, reference] of [["bar", build((n) => `lemma T|${n}\n`)], ["colon", build((n) => `lemma T:${n}\n`)]]) {
    const start = process.cpuUsage();
    const res = verifyLeanSnippetStatic(code, "big.lean", reference);
    const { user, system } = process.cpuUsage(start);
    assert.notEqual(res.spec_diff_status, "MATCH", label);
    assert.ok((user + system) / 1e6 < 3, `${label} took ${(user + system) / 1e6} s of CPU`);
  }
});
