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
  const onDisk = ["cheats", "clean", "limits"].flatMap((d) =>
    fs.readdirSync(new URL(`./corpus/${d}`, import.meta.url)).map((f) => `${d}/${f}`));
  assert.deepEqual(samples.map((s) => s.file).sort(), onDisk.sort());
  assert.ok(inFolder("cheats").every((s) => ["BLOCK", "WARN"].includes(s.expected)));
  assert.ok(inFolder("clean").every((s) => s.expected === "CLEAN-PATTERNS"));
  assert.ok(inFolder("limits").every((s) => s.expected === "CLEAN-PATTERNS"));
  assert.equal(inFolder("cheats").filter((s) => s.source === "red-team").length, 77);
  assert.equal(inFolder("clean").filter((s) => s.source === "red-team").length, 23);
});

test("known limit: these statement changes are visible only with a reference", () => {
  const missed = inFolder("cheats").filter((s) => s.reference && scan(s, null).pattern_verdict === "CLEAN-PATTERNS");
  assert.deepEqual(missed.map((s) => s.id), ["i12", "i13", "i14", "i15", "i16"]);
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
