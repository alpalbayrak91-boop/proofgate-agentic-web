// Every sample in tests/corpus must be reported at the level recorded in its manifest.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import { verifyLeanSnippetStatic } from "../verifier-core.js";
import { tokenizeLean } from "../lean-lexer.js";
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
    ["import Lean\nopen Lean\ndef f (x : Nat) : MetaM Unit := throwError \"bad {x} and {m!\"y {x}\"}\""],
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
