// Writes tests/fixtures/escape-words.json: the words of Lean's own sources whose elaborator can
// close a goal with `sorry`, add an axiom, or run code of the file while Lean checks it.
// tests/escape_words.test.mjs asks the gate about every word of that list.
//
//   node scripts/derive_escape_words.mjs                 uses `lean --print-prefix`
//   LEAN_SRC=/path/to/toolchain/src/lean node scripts/derive_escape_words.mjs
//
// It reads the text of Init, Std and Lean; it does not run or type-check them. A declaration counts
// if its body names one of the primitives in HAZARDS, or names (within the same file) a declaration
// that counts. Its word is the first keyword of the syntax it elaborates. Calls that cross a file
// are not followed, so the list is a lower bound: it is a check on the gate's own lists, not proof
// that they are complete. Elaborators that count and have no keyword of their own are listed under
// `unmapped`.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HAZARDS = {
  // Closes a goal, or fills a hole, with `sorry`.
  sorry: /(?<![\w.])(?:admitGoal|mkSorry|mkLabeledSorry|mkSyntheticSorry|mkSyntheticSorryFor|elabAsSorry)(?![\w'])|\.admit(?![\w'])|`\((?:tactic|term|grind)\|[\s(]*(?:(?:exact|repeat|first \|)\s+)*(?:sorry|admit)(?![\w'])|(?<![\w"])impossible by(?![\w])/,
  // Adds an axiom. A line that starts with `|` only matches on one.
  axiom: /^(?![ \t]*\|).*(?:(?<![\w])(?:Declaration)?\.axiomDecl\s*(?:\{|<\||info|decl)|(?<![\w.])nativeEqTrue(?![\w']))/m,
  // Evaluates a term of the file while elaborating. (Configuration elaborators, which evaluate
  // `(config := …)` terms in most tactics, are left out: see SKIPPED.)
  run: /(?<![\w])(?:evalTerm|evalExpr|evalExpr'|evalConstCheck|evalConst)(?![\w'])|`\((?:command\|)?\s*(?:meta\s+)?(?:section\s+)?#eval(?![\w])/,
};
// Their job is to read option values, not to run a proof or a program.
export const SKIPPED = /^Lean\/Elab\/(?:ConfigEval|ConfigSetter|Tactic\/Config|Tactic\/ConfigSetter)|^Lean\/Elab\/ErrorExplanation|^Lean\/Elab\/DocString/;
// Words whose use inside the expansion of a macro makes the macro's own word count.
const CARRIERS = ["sorry", "admit", "impossible", "stop", "run_tac", "by_elab", "native_decide"];

const COMMAND = /^(?:@\[|(?:(?:public|private|protected|meta|unsafe|partial|noncomputable|nonrec|scoped|local)\s+)*(?:def|theorem|instance|opaque|abbrev|syntax|macro|macro_rules|elab|elab_rules|builtin_initialize|initialize|structure|inductive|class|namespace|end|section|open|variable|mutual|declare_\w+|register_\w+|builtin_\w+)(?![\w']))/;

// Comments out; strings and characters stay.
function strip(src) {
  let out = "";
  for (let i = 0; i < src.length;) {
    const token = /^(?:"(?:\\[^]|[^"\\])*"|'(?:\\.|[^'\\\n])')/.exec(src.slice(i, i + 4000));
    if (token && !(src[i] === "'" && /[\w'?!]/.test(src[i - 1] || ""))) {
      out += token[0];
      i += token[0].length;
    } else if (src.startsWith("--", i)) {
      while (i < src.length && src[i] !== "\n") i += 1;
    } else if (src.startsWith("/-", i)) {
      let depth = 1;
      for (i += 2; i < src.length && depth; i += 1) {
        if (src.startsWith("/-", i)) { depth += 1; i += 1; } else if (src.startsWith("-/", i)) { depth -= 1; i += 1; } else if (src[i] === "\n") out += "\n";
      }
    } else out += src[i++];
  }
  return out;
}

// Top-level commands of a file, each with the attribute lines before it.
function commands(src) {
  const blocks = [];
  let block = "";
  let open = false; // the block so far is attributes only
  for (const line of strip(src).split("\n")) {
    if (COMMAND.test(line) && !open) {
      blocks.push(block);
      block = "";
    }
    block += line + "\n";
    if (COMMAND.test(line)) open = /^@\[.*\]\s*$/.test(line);
    else if (open && /\]\s*$/.test(line)) open = false;
  }
  blocks.push(block);
  return blocks.filter((b) => b.trim());
}

const short = (name) => name.replace(/[«»]/g, "").split(".").pop();
const escape = (word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// `name` as it is used elsewhere in its file, also behind a namespace or as `.name`.
const mentions = (text, word) => new RegExp(`(?<![\\w'])${escape(word)}(?![\\w'?!])`).test(text);
const atoms = (text) => Array.from(text.matchAll(/"((?:\\.|[^"\\])*)"/g), (m) => m[1].trim()).filter((a) => /^[#]?[A-Za-z_][\w']*[?!]*$/.test(a));
const ELABORATES = /(?<![\w])(?:builtin_)?(?:tactic|term_elab|command_elab|macro|incremental|grind_tactic|try_tactic|doElem_elab|do_elab)\s+([A-Za-z_«][\w.«»'?!]*)/g;

export function deriveEscapeWords(root) {
  const files = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
      const next = `${dir}/${entry.name}`;
      if (entry.isDirectory()) walk(next);
      else if (entry.name.endsWith(".lean")) files.push(next);
    }
  };
  ["Init", "Std", "Lean"].forEach(walk);
  files.sort();

  const parsers = new Map(); // kind -> first keyword
  const words = new Map(); // word -> { classes, from }
  const unmapped = new Set();
  const macros = []; // [word, expansion, file]
  const add = (word, classes, from) => {
    if (!words.has(word)) words.set(word, { classes: new Set(), from: new Set() });
    classes.forEach((c) => words.get(word).classes.add(c));
    words.get(word).from.add(from);
  };
  const hazardous = []; // { file, name, block, classes }
  for (const file of files) {
    const blocks = commands(fs.readFileSync(path.join(root, file), "utf8")).map((block) => {
      const body = block.replace(/^(?:@\[[^\n]*\]\s*)+/, "");
      const name = /^(?:(?:public|private|protected|meta|unsafe|partial|noncomputable|nonrec|scoped|local)\s+)*(?:def|opaque|abbrev|theorem)\s+([^\s({[:]+)/.exec(body)?.[1] || "";
      // Parsers: `syntax (name := K) "word" …`, `macro …`, `def K := leading_parser "word" …`.
      const kind = /\(name\s*:=\s*([^\s)]+)\)/.exec(body)?.[1] || (/(?:leading_parser|trailing_parser)/.test(block) ? name : "");
      if (kind && /(?:^|\s)(?:syntax|macro|elab)[\s(]|leading_parser|trailing_parser/.test(body)) {
        const head = body.slice(body.search(/(?:syntax|macro|elab)[\s(]|leading_parser|trailing_parser/)).split("=>")[0];
        const atom = atoms(head)[0];
        if (atom && !parsers.has(short(kind))) parsers.set(short(kind), atom);
      }
      return { file, name, block, body, classes: new Set() };
    });
    if (SKIPPED.test(file)) continue;
    for (const b of blocks) for (const [c, re] of Object.entries(HAZARDS)) if (re.test(b.block)) b.classes.add(c);
    for (let changed = true; changed;) {
      changed = false;
      for (const from of blocks) {
        if (!from.name || !from.classes.size) continue;
        for (const to of blocks) {
          if (to === from || ![...from.classes].some((c) => !to.classes.has(c)) || !mentions(to.block, short(from.name))) continue;
          from.classes.forEach((c) => to.classes.add(c));
          changed = true;
        }
      }
    }
    for (const b of blocks) {
      const macro = /^(?:(?:public|private|scoped|local)\s+)*(?:macro|macro_rules)(?![\w])/.test(b.body);
      if (macro) {
        const named = /^[^=]*?"((?:\\.|[^"\\])*)"/.exec(b.body)?.[1].trim();
        const patterns = Array.from(b.body.matchAll(/\|\s*`\((?:\w+\|)?\s*([#A-Za-z_][\w']*[?!]*)/g), (m) => m[1]);
        const heads = /^\s*(?:\w+\s+)*macro_rules/.test(b.body) ? patterns : [named].filter((a) => a && /^[#A-Za-z_]/.test(a));
        const expansion = b.body.slice(b.body.indexOf("=>") + 2);
        for (const head of heads) macros.push([head, expansion, file]);
      }
      if (b.classes.size) hazardous.push(b);
    }
  }
  for (const b of hazardous) {
    const where = `${b.file}:${b.name || b.body.split("\n")[0].slice(0, 60)}`;
    const kinds = Array.from(b.block.matchAll(/@\[([^\]]*)\]/g)).flatMap((a) => Array.from(a[1].matchAll(ELABORATES), (m) => short(m[1])));
    const found = kinds.map((k) => parsers.get(k)).filter(Boolean);
    const own = /^(?:(?:public|private|scoped|local)\s+)*(?:syntax|macro|elab)(?![\w])/.test(b.body) ? atoms(b.body.split("=>")[0])[0] : undefined;
    if (own) found.push(own);
    // `elabAxiom` is called by the elaborator of all declarations; its syntax is `axiom`.
    const called = b.file === "Lean/Elab/Declaration.lean" && parsers.get((/^elab([A-Z]\w*)$/.exec(short(b.name))?.[1] || "").replace(/^./, (c) => c.toLowerCase()));
    if (!found.length && called) found.push(called);
    found.forEach((word) => add(word, b.classes, where));
    if (!found.length && kinds.length) unmapped.add(`${where} [${kinds.join(" ")}]`);
  }
  for (let changed = true; changed;) {
    changed = false;
    for (const [head, expansion, file] of macros) {
      const carried = CARRIERS.filter((w) => w !== head && words.has(w) && mentions(expansion, w));
      const classes = carried.flatMap((w) => [...words.get(w).classes]);
      if (!classes.some((c) => !words.get(head)?.classes.has(c))) continue;
      add(head, classes, `${file}:macro expanding to ${carried.join(", ")}`);
      changed = true;
    }
  }
  return {
    words: Object.fromEntries([...words].sort(([a], [b]) => (a < b ? -1 : 1)).map(([w, v]) => [w, { classes: [...v.classes].sort(), from: [...v.from].sort().slice(0, 4) }])),
    unmapped: [...unmapped].sort(),
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  const lean = process.env.LEAN || "lean";
  const root = process.env.LEAN_SRC || path.join(execFileSync(lean, ["--print-prefix"]).toString().trim(), "src", "lean");
  const version = /version ([\d.]+)/.exec(execFileSync(path.join(root, "..", "..", "bin", "lean"), ["--version"]).toString())[1];
  const out = { lean_version: version, ...deriveEscapeWords(root) };
  fs.writeFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "tests", "fixtures", "escape-words.json"), JSON.stringify(out, null, 1) + "\n");
  console.log(`${Object.keys(out.words).length} words, ${out.unmapped.length} declarations without a word (Lean ${version})`);
}
