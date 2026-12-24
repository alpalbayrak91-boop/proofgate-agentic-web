// lean-lexer.js against Lean's own tokenizer: tests/fixtures/lean-tokens.json holds short sources
// and where Lean 4.37.1 ends each token in them. The table was written by Lean itself
// (scripts/make_token_table.mjs); this test does not need Lean.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import { tokenizeLean } from "../lean-lexer.js";
import { verifyLeanSnippetStatic } from "../verifier-core.js";

const table = JSON.parse(fs.readFileSync(new URL("./fixtures/lean-tokens.json", import.meta.url), "utf8"));
const groups = [...new Set(table.cases.map((c) => c.group))];

// What decides which text is code: literals, comments, numbers and «names», up to `limit`. Where
// one comment ends and the next begins makes no difference, so comments with only white space
// between them are one.
function boundaries(source, tokens, comments, limit) {
  const merged = [];
  for (const [s, e] of comments) {
    const before = merged[merged.length - 1];
    if (before && !source.slice(before[1], s).trim()) before[1] = e;
    else merged.push([s, e]);
  }
  return [
    ...tokens.filter(([kind, s, e]) => ["str", "char", "num"].includes(kind) || (kind !== "doc" && source.slice(s, e).includes("«"))),
    ...merged.map(([s, e]) => ["comment", s, s + source.slice(s, e).trimEnd().length]),
  ].filter(([, s, e]) => s < limit && e <= limit).sort((a, b) => a[1] - b[1]).map((t) => t.join(" ")).join(", ");
}

// Lean's reading. Between its tokens there is only white space and comments.
function leanReading({ source, tokens, error }) {
  const comments = [];
  let at = 0;
  for (const [kind, s, e] of [...tokens, ["end", error ?? source.length]]) {
    const gap = source.slice(at, s);
    if (gap.trim()) comments.push([at + gap.length - gap.trimStart().length, s]);
    if (kind === "doc") comments.push([s, e]);
    at = e;
  }
  return boundaries(source, tokens, comments, error ?? Infinity);
}

function scanReading({ source, error }, glue) {
  const { tokens, comments, forks, problems } = tokenizeLean(source, "plain", { glue });
  return { text: boundaries(source, tokens.map((t) => [t.t, t.s, t.e]), comments, error ?? Infinity), forks, problems };
}

test("the table is there: at least 300 sources, written by Lean 4.37.1", () => {
  assert.equal(table.lean, "4.37.1");
  assert.ok(table.cases.length >= 300, `${table.cases.length} sources`);
  assert.deepEqual(groups, ["number", "character", "string", "raw string", "comment", "documentation comment", "«name»"]);
  for (const { source, tokens } of table.cases) {
    for (const [, s, e] of tokens) assert.ok(s < e && e <= source.length, JSON.stringify(source));
  }
});

for (const group of groups) {
  test(`${group}: literals, comments, numbers and «names» end where Lean ends them`, () => {
    let one = 0;
    const wrong = [];
    const cases = table.cases.filter((c) => c.group === group);
    for (const c of cases) {
      const lean = leanReading(c);
      const fresh = scanReading(c, "fresh");
      const glued = scanReading(c, "glued");
      // Where the scan keeps two readings, one of them has to be Lean's.
      const readings = fresh.forks.length || glued.forks.length ? [fresh.text, glued.text] : [fresh.text];
      if (readings.length === 1) one += 1;
      if (!readings.includes(lean)) wrong.push(`${JSON.stringify(c.source)}\n    Lean: ${lean}\n    scan: ${readings.join("\n      or: ")}`);
    }
    assert.equal(wrong.length, 0, `${wrong.length} of ${cases.length} differ:\n${wrong.join("\n")}`);
    assert.ok(one > cases.length / 2, `only ${one} of ${cases.length} sources have one reading`);
  });
}

test("a number that Lean cannot read is reported, and one that it can read is not", () => {
  for (const c of table.cases.filter((x) => x.group === "number")) {
    const { problems } = tokenizeLean(c.source);
    const malformed = problems.filter((p) => p.kind === "malformed number");
    // Lean's first error is at a digit exactly if it is about a number.
    if (c.error !== null && /[0-9]/.test(c.source[c.error])) assert.equal(malformed[0]?.at, c.error, JSON.stringify(c.source));
    else assert.ok(malformed.every((p) => c.error !== null && p.at > c.error), JSON.stringify(c.source));
  }
});
