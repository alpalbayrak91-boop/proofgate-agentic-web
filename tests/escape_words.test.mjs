// The gate's word lists against a list that was not written by hand: the words of Lean's own
// sources that can end in `sorry`, add an axiom or run code (scripts/derive_escape_words.mjs).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { verifyLeanSnippetStatic } from "../verifier-core.js";
import { deriveEscapeWords } from "../scripts/derive_escape_words.mjs";

const read = (file) => fs.readFileSync(new URL(file, import.meta.url), "utf8");
const table = JSON.parse(read("./fixtures/escape-words.json"));

// A word is flagged if the gate reports it as a tactic, as a term or as a command.
const flagged = (word) => [`theorem t : 1 = 1 := by ${word}`, `theorem t : 1 = 1 := ${word} x`, `${word} x`]
  .some((code) => verifyLeanSnippetStatic(code).pattern_verdict !== "CLEAN-PATTERNS");

test("every derived word is flagged, or the README names it as not flagged", () => {
  const line = read("../README.md").split("\n").find((l) => l.startsWith("Derived words that the gate does not flag"));
  assert.ok(line, "the README has no list of unflagged words");
  const named = Array.from(line.slice(line.indexOf(":") + 1).matchAll(/`([^`]+)`/g), (m) => m[1]).sort();
  assert.deepEqual(Object.keys(table.words).filter((w) => !flagged(w)).sort(), named);
});

test("the derived list holds the words that the last verification found by hand", () => {
  for (const word of ["sorry", "admit", "stop", "impossible", "try?", "by_elab", "run_tac", "run_cmd", "run_elab", "axiom", "native_decide"]) {
    assert.ok(table.words[word], word);
    assert.ok(flagged(word), word);
  }
});

// Where the sources of that Lean version are at hand, the committed list must be what they give.
// CI checks them out and sets LEAN_SRC.
const source = [process.env.LEAN_SRC, path.join(os.homedir(), ".elan", "toolchains", `leanprover--lean4---v${table.lean_version}`, "src", "lean")]
  .find((dir) => dir && fs.existsSync(path.join(dir, "Lean")));
test(`the committed list is what the sources of Lean ${table.lean_version} give`, { skip: !source && !process.env.CI && "no Lean sources here" }, () => {
  assert.ok(source, "set LEAN_SRC to the sources of Lean");
  const { words, unmapped } = table;
  assert.deepEqual(deriveEscapeWords(source), { words, unmapped });
});
