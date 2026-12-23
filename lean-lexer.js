// A small Lean 4 tokenizer for the static gate (pure, DOM-free, no dependencies).
//
// It follows the token rules in Lean's own `src/lean/Lean/Parser/Basic.lean` and
// `StrInterpolation.lean`, so that text inside comments and string literals is never mistaken for
// code, and code is never mistaken for a comment or a string. It is a tokenizer, not a parser: it
// has no grammar, no environment and no knowledge of tokens added by imported modules.
//
// One thing cannot be settled without a grammar: whether `{...}` inside a string literal is code.
// `dbg_trace "{"` is interpolated as a term and plain text as a tactic. `throwError "{"` is
// interpolated only where `throwError` is Lean's macro. `x |>.s! "{"` calls a function named `s!`.
// A macro of the file can do either. So the reading is a parameter, and the caller scans more than
// one (`readingsOf` in lean-patterns.js):
//   "plain"   no string holds code, except one that Lean interpolates wherever it accepts it:
//             `s!"…"` or `f!"…"` with the quote directly after the name (`sure`)
//   "all"     every string holds code, except raw strings
//   "likely"  the strings after the names listed below hold code. This is the reading Lean most
//             probably takes; it is a guess, and nothing depends on it being right.
// A function `(n) => boolean` decides for the n-th string that is not sure (used by the tests).
//
// Token: { t, v, n, q, s, e, nl, sp }
//   t   "id" | "name" (`foo) | "num" | "str" | "char" | "sym"
//   v   source text          n  normalized identifier («» removed where redundant, `_root_.` dropped)
//   q   true if any component was written with «...» (a quoted identifier is never a keyword)
//   s,e source offsets       nl first token on its line     sp whitespace or comment before it

const ID_FIRST = /[A-Za-z_α-κμ-ωΑ-ΟΡ΢Τ-Ωϊ-ϻἀ-῾℀-⅏\u{1d49c}-\u{1d59f}À-ÖØ-öø-ÿĀ-ſ]/u;
const ID_REST = /[A-Za-z0-9_'!?α-κμ-ωΑ-ΟΡ΢Τ-Ωϊ-ϻἀ-῾℀-⅏\u{1d49c}-\u{1d59f}À-ÖØ-öø-ÿĀ-ſ₀-₉ₐ-ₜᵢ-ᵪⱼ]/u;

// Multi-character tokens. `//`, `\/` and `<-` matter most: after them, a following `-` does not
// open a comment (`{x : Int //-1 < x}` and `<--1` are real code).
const SYMBOLS = [
  "<|>", "|>.", ">>=", "<$>", "<*>", "<->", "&&&", "|||", "^^^", "<<<", ">>>", "~~~", "...", "⁻¹'",
  ":=", "=>", "->", "<-", "<=", ">=", "!=", "==", "&&", "||", "++", "::", "..", "<|", "|>", "//", "\\/", "/\\",
  "<;>", ">>", "@[", "×'", "⊕'", "Σ'", "∑'", "∏'", "''", "⁻¹",
].sort((a, b) => b.length - a.length);

// Names that Lean's own libraries follow with an interpolated string. Only the "likely" reading
// uses these lists.
const CORE_HEADS = new Set(["s!", "f!", "println!", "dbg_trace"]); // syntax of Init: no import needed
const LEAN_HEADS = new Set(["m!", "throwError", "reportIssue!", "reportDbgIssue!", "reportEMatchIssue!"]);
// The string comes after one or two other arguments: `throwErrorAt ref "…"`.
const LEAN_HEADS_LATER = new Set([
  "throwErrorAt", "throwNamedError", "throwNamedErrorAt", "logNamedError", "logNamedErrorAt", "logNamedWarning", "logNamedWarningAt",
]);
const TRACE_HEADS = new Set(["trace", "trace_goal"]);
// A new declaration ends the wait for that string.
const DECLARATIONS = new Set([
  "def", "abbrev", "theorem", "lemma", "example", "instance", "axiom", "opaque", "structure", "inductive", "coinductive", "class",
  "namespace", "section", "end", "mutual", "macro", "syntax", "elab", "notation",
]);
// `s!"…"` and `f!"…"` are syntax of Init. Written without a space, nothing else in Lean can parse them.
export const SURE_PREFIXES = ["s!", "f!"];
const SURE = new Set(SURE_PREFIXES);
// What may follow a backslash in a string; `\{` only in an interpolated one. Anything else is an
// error in Lean, and Lean then goes on reading inside the string.
const ESCAPE = /^(?:[\\"'rnt]|x[0-9a-fA-F]{2}|u[0-9a-fA-F]{4}|\r?\n[ \t]*(?!\r?\n))/;

// `#` commands of core Lean. Lean takes the longest known token, so `#evalx` is `#eval x`.
const HASH_COMMAND = /^#(?:check_tactic_failure|check_assertions|check_failure|check_tactic|check_simp|check|discr_tree_simp_key|discr_tree_key|dump_async_env_state|eval!|eval|exit|grind_lint|guard_panic|guard_expr|guard_msgs|guard|import_path|info_trees|print|reduce|show_deprecated_modules|synth|time|version|where|widget|with_exporting)/;

export const BRACKETS = { "(": ")", "[": "]", "{": "}", "⟨": "⟩", "⦃": "⦄", "@[": "]" };
export const CLOSERS = new Set(Object.values(BRACKETS));

// Can the token be the end of a term, as opposed to an operator that needs something after it?
export const endsTerm = (tok) => tok !== undefined && (tok.t !== "sym" || CLOSERS.has(tok.v) || tok.v === "›");

// Is the token at k the field name in `x.name`? A dot with nothing directly before it is a tactic
// bullet (`.sorry`) or the start of a dotted name, not a field access.
export function isFieldName(tokens, k) {
  const dot = tokens[k - 1];
  return dot !== undefined && dot.t === "sym" && dot.v === "." && !tokens[k].sp && !dot.sp && !dot.nl &&
    tokens[k - 2] !== undefined && tokens[k - 2].t !== "num" && endsTerm(tokens[k - 2]);
}

// `reading` is "plain", "all", "likely" or a function (see the top of this file). `sure` holds the
// names after which a string is interpolated in every reading. `lean` says whether names that are
// macros only after `import Lean`, such as `throwError`, count in the "likely" reading.
export function tokenizeLean(source, reading = "plain", { sure = SURE, lean = true } = {}) {
  const src = String(source || "");
  const tokens = [];
  const problems = [];
  const comments = []; // [start, end) ranges, used to blank comments without touching anything else
  const interpolation = []; // brace depth for each open `{` of an interpolated string
  const spans = []; // [start, end] of every string literal, holes included; end is -1 while it is open
  const holders = []; // the span of the string that each open `{` belongs to
  let i = 0;
  let nl = true;
  let sp = true;
  let depth = 0;
  let later = -1; // "likely" only: bracket depth at a name such as `throwErrorAt`, until its string or the next declaration
  let undecided = 0; // strings met so far that are not sure

  const charAt = (k) => (k < src.length ? String.fromCodePoint(src.codePointAt(k)) : "");
  const problem = (kind, at) => problems.push({ kind, at });
  const push = (t, s, e, extra) => {
    tokens.push({ t, v: src.slice(s, e), n: "", q: false, s, e, nl, sp, ...extra });
    nl = false;
    sp = false;
    if (t !== "sym") return;
    if (BRACKETS[src.slice(s, e)]) depth += 1;
    else if (CLOSERS.has(src.slice(s, e))) {
      depth -= 1;
      if (depth < later) later = -1;
    }
  };

  // Does the string literal that starts here hold code in this reading?
  function holdsCode() {
    const at = tokens.length - 1;
    const prev = tokens[at];
    const dot = tokens[at - 1];
    // After a dot the name is a field or a function, not syntax: `x |>.s! "{"`, `(·.s! "{")`.
    const dotted = dot !== undefined && dot.t === "sym" && (dot.v === "." || dot.v === "|>.");
    const head = prev !== undefined && prev.t === "id" && !prev.q && !dotted ? prev.v : "";
    if (head && !sp && sure.has(head)) return true;
    undecided += 1;
    if (typeof reading === "function") return Boolean(reading(undecided - 1));
    if (reading !== "likely") return reading === "all";
    if (CORE_HEADS.has(head) || (lean && (LEAN_HEADS.has(head) || (/^[^.]+!$/.test(head) && head !== "panic!")))) return true;
    if (prev !== undefined && prev.v === "]" && tokens[at - 1]?.t === "id" && tokens[at - 2]?.v === "[" && !tokens[at - 2].sp) {
      const name = tokens[at - 3]?.v;
      if (name === "Macro.trace" || (lean && TRACE_HEADS.has(name))) return true;
    }
    if (!lean || later !== depth) return false;
    later = -1;
    return true;
  }

  function comment(start) {
    // Lean consumes the character after the opening `/-` unconditionally, so `/-/- a -/` is closed
    // by the first `-/`, and `/--/` is not closed at all.
    let k = start + 2 + charAt(start + 2).length;
    let depth = 1;
    while (k < src.length) {
      if (src.startsWith("-/", k)) {
        depth -= 1;
        k += 2;
        if (depth === 0) return k;
      } else if (src.startsWith("/-", k)) {
        depth += 1;
        k += 2;
      } else k += 1;
    }
    problem("unterminated comment", start);
    return src.length;
  }

  // Scan string text from k. Returns after the closing quote, or after the `{` of an interpolation.
  function stringText(start, k, interpolated, span) {
    while (k < src.length) {
      const c = src[k];
      if (c === "\\") {
        if (src[k + 1] === "{") {
          if (!interpolated) problem("an escaped `{` in a string that may be plain text", k);
        } else if (!ESCAPE.test(src.slice(k + 1, k + 40))) problem("invalid escape sequence in a string", k);
        k += 2;
      } else if (c === '"') {
        push("str", start, k + 1);
        span[1] = k + 1;
        return k + 1;
      } else if (c === "{" && interpolated) {
        push("str", start, k);
        push("sym", k, k + 1);
        interpolation.push(0);
        holders.push(span);
        return k + 1;
      } else k += 1;
    }
    problem("unterminated string", start);
    push("str", start, src.length);
    return src.length;
  }

  function identifier(start) {
    let k = start;
    const parts = [];
    let q = false;
    for (;;) {
      if (src[k] === "«") {
        const end = src.indexOf("»", k);
        if (end < 0) {
          problem("unterminated «identifier»", k);
          return { end: src.length, n: parts.join("."), q: true };
        }
        const raw = src.slice(k + 1, end);
        q = true;
        const simple = ID_FIRST.test(charAt(k + 1)) && Array.from(raw).every((c) => ID_REST.test(c));
        parts.push(simple ? raw : `«${raw}»`);
        k = end + 1;
      } else {
        const from = k;
        while (k < src.length && ID_REST.test(charAt(k))) k += charAt(k).length;
        parts.push(src.slice(from, k));
      }
      const next = charAt(k + 1);
      if (src[k] === "." && next && (next === "«" || ID_FIRST.test(next))) k += 1;
      else break;
    }
    if (parts.length > 1 && parts[0] === "_root_") parts.shift();
    return { end: k, n: parts.join("."), q };
  }

  while (i < src.length) {
    const c = charAt(i);
    if (/\s/.test(c)) {
      if (c === "\n") nl = true;
      sp = true;
      i += 1;
      continue;
    }
    if (src.startsWith("--", i)) {
      const end = src.indexOf("\n", i);
      comments.push([i, end < 0 ? src.length : end]);
      i = end < 0 ? src.length : end;
      sp = true;
      continue;
    }
    if (src.startsWith("/-", i)) {
      const end = comment(i);
      comments.push([i, end]);
      if (src.slice(i, end).includes("\n")) nl = true;
      i = end;
      sp = true;
      continue;
    }
    if (c === '"') {
      spans.push([i, -1]);
      i = stringText(i, i + 1, holdsCode(), spans[spans.length - 1]);
      continue;
    }
    if (c === "'" && src[i + 1] !== "'") {
      const m = /^'(?:\\(?:x[0-9a-fA-F]{2}|u[0-9a-fA-F]{4}|[\\"'rnt])|[^\\])'/u.exec(src.slice(i, i + 9));
      if (m) {
        push("char", i, i + m[0].length);
        i += m[0].length;
        continue;
      }
    }
    if (c >= "0" && c <= "9") {
      const m = /^(?:0[xX][0-9a-fA-F_]+|0[bB][01_]+|0[oO][0-7_]+|[0-9][0-9_]*(?:\.(?=[0-9])[0-9_]+)?(?:[eE][+-]?[0-9]+)?)/.exec(src.slice(i, i + 4096));
      push("num", i, i + m[0].length);
      i += m[0].length;
      continue;
    }
    if (c === "r") {
      // Directly after a dot Lean reads a field name, so `x.1.r"…"` is no raw string.
      const last = tokens[tokens.length - 1];
      const field = !sp && last !== undefined && last.t === "sym" && (last.v === "." || last.v === "|>.");
      const m = field ? null : /^r(#*)"/.exec(src.slice(i, i + 256));
      if (m) {
        const close = src.indexOf('"' + m[1], i + m[0].length);
        if (close < 0) problem("unterminated string", i);
        const end = close < 0 ? src.length : close + 1 + m[1].length;
        spans.push([i, close < 0 ? -1 : end]);
        push("str", i, end);
        i = end;
        continue;
      }
    }
    const tick = c === "`" && (src[i + 1] === "«" || ID_FIRST.test(charAt(i + 1)));
    if (c === "#") {
      // Anything else after `#` is an operator (`0#w`, `#s`), unless it starts a line like a command
      // from an imported module (`#find`).
      const m = HASH_COMMAND.exec(src.slice(i, i + 40));
      const atLineStart = (i === 0 || src[i - 1] === "\n") && (!tokens.length || endsTerm(tokens[tokens.length - 1]));
      const end = m ? i + m[0].length : atLineStart && /[a-z]/.test(src[i + 1] || "") ? identifier(i + 1).end : i;
      if (end > i) {
        push("id", i, end, { n: src.slice(i, end) });
        i = end;
        continue;
      }
    }
    if (tick || c === "«" || ID_FIRST.test(c)) {
      const id = identifier(tick ? i + 1 : i);
      push(tick ? "name" : "id", i, id.end, { n: id.n, q: id.q });
      if (!tick && !id.q && LEAN_HEADS_LATER.has(id.n)) later = depth;
      else if (!tick && !id.q && DECLARATIONS.has(id.n)) later = -1;
      i = id.end;
      continue;
    }
    if (interpolation.length) {
      const top = interpolation.length - 1;
      if (c === "{") interpolation[top] += 1;
      else if (c === "}" && interpolation[top] > 0) interpolation[top] -= 1;
      else if (c === "}") {
        interpolation.pop();
        push("sym", i, i + 1);
        i = stringText(i + 1, i + 1, true, holders.pop());
        continue;
      }
    }
    if (src.startsWith("]'", i)) {
      push("sym", i, i + 1);
      push("sym", i + 1, i + 2);
      i += 2;
      continue;
    }
    const symbol = SYMBOLS.find((x) => src.startsWith(x, i)) || c;
    push("sym", i, i + symbol.length);
    i += symbol.length;
  }
  if (interpolation.length) problem("unterminated string", src.length);
  return { source: src, tokens, comments, problems, spans };
}

// Source text with comments replaced by a space (newlines kept). Strings and «names» are untouched.
export function stripLeanComments(source) {
  const { source: src, comments } = tokenizeLean(source);
  let out = "";
  let at = 0;
  for (const [s, e] of comments) {
    out += src.slice(at, s) + " " + src.slice(s, e).replace(/[^\n]/g, "");
    at = e;
  }
  return out + src.slice(at);
}
