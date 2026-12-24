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
// between them are one. In the path of a field only literals and comments count: `1.2` is there two
// indices and a dot for Lean and can be one number for the scan, but no text depends on that.
const KINDS = { "field path": ["str", "char"] };
function boundaries(source, tokens, comments, limit, kinds = ["str", "char", "num"]) {
  const merged = [];
  for (const [s, e] of comments) {
    const before = merged[merged.length - 1];
    if (before && !source.slice(before[1], s).trim()) before[1] = e;
    else merged.push([s, e]);
  }
  return [
    ...tokens.filter(([kind, s, e]) => kinds.includes(kind) || (kind !== "doc" && source.slice(s, e).includes("«"))),
    ...merged.map(([s, e]) => ["comment", s, s + source.slice(s, e).trimEnd().length]),
  ].filter(([, s, e]) => s < limit && e <= limit).sort((a, b) => a[1] - b[1]).map((t) => t.join(" ")).join(", ");
}

// Lean's reading. Between its tokens there is only white space and comments.
function leanReading({ group, source: given, tokens, error }) {
  const source = given.replace(/\r\n/g, "\n"); // the text that the offsets of the table count in
  const comments = [];
  let at = 0;
  for (const [kind, s, e] of [...tokens, ["end", error ?? source.length]]) {
    const gap = source.slice(at, s);
    if (gap.trim()) comments.push([at + gap.length - gap.trimStart().length, s]);
    if (kind === "doc") comments.push([s, e]);
    at = e;
  }
  return boundaries(source, tokens, comments, error ?? Infinity, KINDS[group]);
}

function scanReading({ group, source: given, error }, glue) {
  const { source, tokens, comments, forks, problems } = tokenizeLean(given, "plain", { glue });
  return { text: boundaries(source, tokens.map((t) => [t.t, t.s, t.e]), comments, error ?? Infinity, KINDS[group]), forks, problems };
}

test("the table is there: at least 300 sources, written by Lean 4.37.1", () => {
  assert.equal(table.lean, "4.37.1");
  assert.ok(table.cases.length >= 300, `${table.cases.length} sources`);
  assert.deepEqual(groups, ["number", "character", "string", "raw string", "comment", "documentation comment", "«name»", "field path", "symbol", "line end"]);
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
      // An index and then a quote are two such places, and Lean may read one as "glued" and the
      // other as "fresh". The gate then searches the strings as well (see `firstWildFork`).
      else if (group === "field path") for (let mask = 1; mask < 8; mask += 1) readings.push(scanReading(c, (n) => (mask >> n) % 2 === 1).text);
      if (!readings.includes(lean)) wrong.push(`${JSON.stringify(c.source)}\n    Lean: ${lean}\n    scan: ${readings.join("\n      or: ")}`);
    }
    assert.equal(wrong.length, 0, `${wrong.length} of ${cases.length} differ:\n${wrong.join("\n")}`);
    // Digits that begin the path of a field are such a place, and so is a quote after a symbol.
    if (!["field path", "symbol"].includes(group)) assert.ok(one > cases.length / 2, `only ${one} of ${cases.length} sources have one reading`);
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
