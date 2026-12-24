// A small Lean 4 tokenizer for the static gate (pure, DOM-free, no dependencies).
//
// It follows the token rules in Lean's own `src/lean/Lean/Parser/Basic.lean` and
// `StrInterpolation.lean`, so that text inside comments and string literals is never mistaken for
// code, and code is never mistaken for a comment or a string. It is a tokenizer, not a parser: it
// has no grammar, no environment and no token table.
//
// Two things cannot be settled without them. Each is a parameter, and the caller scans more than
// one reading (`readingsOf` in lean-patterns.js).
//
// 1. Whether `{...}` inside a string literal is code. `dbg_trace "{"` is interpolated as a term and
//    plain text as a tactic. `throwError "{"` is interpolated only where `throwError` is Lean's
//    macro. `x |>.s! "{"` calls a function named `s!`. A macro of the file can do either.
//      "plain"   no string holds code, except one that Lean interpolates wherever it accepts it:
//                `s!"…"` or `f!"…"` with the quote directly after the name (`sure`)
//      "all"     every string holds code, except raw strings
//      "likely"  the strings after the names listed below hold code. This is the reading Lean most
//                probably takes; it is a guess, and nothing depends on it being right.
//    A function `(n) => boolean` decides for the n-th string that is not sure (used by the tests).
//
// 2. Where a token ends. Lean takes the longest entry of its token table, and that table depends
//    on the imports, on `open` and on the syntax of the file. `w⁻¹'"'` is `⁻¹` and the character
//    `'"'` in core Lean, and `⁻¹'` and an open string with Mathlib. `5#'('"'` is `#`, the
//    character `'('` and an open string, or after `open BitVec` the token `#'`, `(` and the
//    character `'"'`. So text that could start a token of its own directly after a symbol is read
//    both ways (`glue`):
//      "fresh"  it starts a token: a character literal or a raw string. This is what Lean does
//               when no longer token applies.
//      "glued"  its first character belongs to what is before it: the quote is the end of an
//               operator, and so is the `r` (or it is a field name), with an ordinary string after it.
//    A token can also end inside the name that follows a symbol: `~m` of Std is one, so that
//    `x ~mr"\"` holds a raw string and `x ~m'"'` a character. For a name directly after a symbol,
//    "fresh" reads the whole name, and "glued" ends it before a quote that can start a character
//    literal, or before a last `r` that can start a raw string.
//    A digit directly after a dot is a place as well, if what follows depends on it: Lean reads
//    only the digits in `p.1e5'` (a field index, then the name `e5'`) and a whole number in
//    `⋆.1e5` if `⋆.` is a token. "fresh" reads the field index, "glued" the number.
//    Digits before a name are one as well, wherever they stand: where Lean updates a field
//    (`{ p with 1e5' := f }`, `where 1e5' := f`) it reads the index 1 and the name `e5'`, and
//    everywhere else a whole number and a quote. "fresh" reads the number, "glued" the index.
//    So is a comment marker behind `<`, `/` or `\`: in `=<<--` Lean has the token `=<<` and a
//    comment, and `x <--1` holds `<-` and a minus sign. "fresh" reads `<-`, "glued" the comment.
//    And so is `#` before letters: `#15ef` can be an anchor of `grind`, which ends after the last
//    hexadecimal digit, so that `#15efinstance` holds the command `instance`.
//    A function `(n) => boolean` decides for the n-th such place. `forks` lists them. After `(`,
//    `[`, `{`, `⟨` and `,` the text always starts a token: no token of core Lean goes on after
//    one of them with a quote or a letter (checked against the token table of Lean 4.37.1 with Std
//    loaded; for other libraries it is an assumption).
//    With `open` nothing is taken as known about the tokens, because the file declares syntax:
//    those five are places like any other, and a comment marker directly after a symbol or a name
//    is one too. `1 ⊹--2` is no comment if the file declares `⊹-`.
//
// Some text is not made of Lean's tokens at all: inside `html% { … }` of Lean.Data.Html, and inside
// the tags of ProofWidgets, a quote or `--` is only a character. The tokenizer reads it as code all
// the same and reports it in `problems`, with a kind that starts with "text ".
//
// Lean turns every CR LF into LF before it reads a file, and so does this. Offsets count in `source`
// of the result.
//
// Token: { t, v, n, q, s, e, nl, sp }
//   t   "id" | "name" (`foo) | "num" | "str" | "char" | "sym"
//   v   source text          n  normalized identifier («» removed where redundant, `_root_.` dropped)
//   q   true if any component was written with «...» (a quoted identifier is never a keyword)
//   s,e source offsets       nl first token on its line     sp whitespace or comment before it
// `n` is for the rules, which must find a name however it is written. Statements are compared by `v`.

const ID_FIRST = /[A-Za-z_α-κμ-ωΑ-ΟΡ΢Τ-Ωϊ-ϻἀ-῾℀-⅏\u{1d49c}-\u{1d59f}À-ÖØ-öø-ÿĀ-ſ]/u;
const ID_REST = /[A-Za-z0-9_'!?α-κμ-ωΑ-ΟΡ΢Τ-Ωϊ-ϻἀ-῾℀-⅏\u{1d49c}-\u{1d59f}À-ÖØ-öø-ÿĀ-ſ₀-₉ₐ-ₜᵢ-ᵪⱼ]/u;

// Multi-character tokens of core Lean. `//`, `\/` and `<-` matter most: after them, a following
// `-` does not open a comment (`{x : Int //-1 < x}` and `<--1` are real code). Apart from the
// comment markers they are the only tokens of core Lean with more than one character that end in
// `-` or `/`. No token that ends in a quote is listed: whether `⁻¹'`, `#'`, `×'` or `]'` is one
// token is not known here (see `glue` above).
const SYMBOLS = [
  "<|>", "|>.", ">>=", "<$>", "<*>", "<->", "&&&", "|||", "^^^", "<<<", ">>>", "~~~", "...",
  ":=", "=>", "->", "<-", "<=", ">=", "!=", "==", "&&", "||", "++", "::", "..", "<|", "|>", "//", "\\/", "/\\",
  "<;>", ">>", "@[", "⁻¹", "=<<", "<=<", "...<", "<...<", "*...<",
].sort((a, b) => b.length - a.length);

// The tokens whose last character could open a comment together with a `-` after it.
const HOLDS_MARKER = new Set(["<-", "//", "\\/"]);

// After one of these a new token starts in every reading, unless the file declares syntax.
export const OPENERS = new Set(["(", "[", "{", "⟨", ","]);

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

// The patterns below are sticky: each is tried at one offset of the source, with no limit on how
// far it reads. (A limit is a second tokenizer rule that Lean does not have.)
// What may follow a backslash in a string; `\{` only in an interpolated one. A backslash before a
// line break skips the line break and the indentation after it, but not a second line break.
// Anything else is an error in Lean, and Lean then goes on reading inside the string.
const ESCAPE = /[\\"'rnt]|x[0-9a-fA-F]{2}|u[0-9a-fA-F]{4}|\n[ \t\r]*(?![ \t\r\n])/y;
const CHARACTER = /'(?:\\(?:x[0-9a-fA-F]{2}|u[0-9a-fA-F]{4}|[\\"'rnt])|[^\\])'/uy;
// `1.` is a number for Lean, and so is `1.e+5`; `1..` is `1` and a symbol.
const NUMBER = /0[xX][0-9a-fA-F_]*|0[bB][01_]*|0[oO][0-7_]*|[0-9][0-9_]*(?:\.(?!\.)(?:[0-9][0-9_]*)?)?(?:[eE][+-]?[0-9][0-9_]*)?/y;
// A prefix with no digit after it, or a `_` with none (`0x`, `0x1_`, `1_`, `1_e5`).
const BROKEN_DIGITS = /^0[xXbBoO]_*$|^0[xX].*_$|^[^xX]*_(?![0-9_])/;
const ASSIGNS = /\s*:=/y;
const DIGITS = /[0-9]+/y;
const FIELD_INDEX = /[1-9][0-9]*/y;
const HEX_DIGITS = /[0-9a-fA-F_]+/y;
// A word that starts a command, or can stand before one. It can follow an anchor such as `#15ef`
// without a space, if it does not start with a hexadecimal digit.
const COMMAND_WORD = /(?:theorem|lemma|instance|opaque|structure|inductive|open|section|namespace|mutual|macro|macro_rules|syntax|notation|notation3|infix|infixl|infixr|prefix|postfix|variable|universe|private|protected|public|noncomputable|partial|unsafe|nonrec|scoped|local|meta|set_option|run_cmd|run_elab|run_meta|initialize|simproc|simproc_decl|register_[a-z_]+|unif_hint|import|include|init_quot|omit)(?![A-Za-z0-9_'!?.])/y;
// `#` commands of core Lean. Lean takes the longest known token, so `#evalx` is `#eval x`.
const HASH_COMMAND = /#(?:check_tactic_failure|check_assertions|check_failure|check_tactic|check_simp|check|discr_tree_simp_key|discr_tree_key|dump_async_env_state|eval!|eval|exit|grind_lint|guard_panic|guard_expr|guard_msgs|guard|html|import_path|info_trees|print|reduce|show_deprecated_modules|synth|time|version|where|widget|with_exporting)/y;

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

// `reading` is "plain", "all", "likely" or a function, and `glue` is "fresh", "glued" or a function
// (see the top of this file). `sure` holds the names after which a string is interpolated in every
// reading. `lean` says whether names that are macros only after `import Lean`, such as
// `throwError`, count in the "likely" reading. `open` says that the tokens of the file are unknown.
export function tokenizeLean(source, reading = "plain", { sure = SURE, lean = true, glue = "fresh", open = false } = {}) {
  const src = String(source || "").replace(/\r\n/g, "\n");
  const tokens = [];
  const problems = [];
  const comments = []; // [start, end) ranges, used to blank comments without touching anything else
  const interpolation = []; // brace depth for each open `{` of an interpolated string
  const spans = []; // [start, end] of every string literal, holes included; end is -1 while it is open
  const holders = []; // the span of the string that each open `{` belongs to
  const forks = []; // offsets where `glue` decided
  let i = 0;
  let nl = true;
  let sp = true;
  let depth = 0;
  let later = -1; // "likely" only: bracket depth at a name such as `throwErrorAt`, until its string or the next declaration
  let undecided = 0; // strings met so far that are not sure

  const charAt = (k) => (k < src.length ? String.fromCodePoint(src.codePointAt(k)) : "");
  const matchAt = (pattern, k) => {
    pattern.lastIndex = k;
    return pattern.exec(src);
  };
  const isSymbol = (tok, v) => tok !== undefined && tok.t === "sym" && tok.v === v;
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

  // Can a longer token start in the token `before` and reach into `tok`? Not over a space, not from
  // a literal, and not from one of the five symbols after which a token always starts. A name can
  // only grow by characters that no name holds (`foo-`, if the file declares it): `names` asks for that.
  const follows = (tok, before, names = false) => before !== undefined && !tok.sp &&
    (before.t === "sym" ? open || !OPENERS.has(before.v) : names && before.t === "id" && !before.v.endsWith("»"));

  // Ask the reading about the place at `at`.
  const decide = (at) => {
    forks.push(at);
    return typeof glue === "function" ? Boolean(glue(forks.length - 1)) : glue === "glued";
  };

  // The text at i could start a token. Does it belong to the token before it in this reading?
  const glued = (names) => follows({ sp }, tokens[tokens.length - 1], names) && decide(i);

  // The number at k, read as `numberFnAux` in Lean's Parser/Basic.lean reads it, and whether Lean
  // reports an error there: a prefix or a `_` without a digit after it, an exponent without digits
  // (`1e`, `1.5e+`), or a name directly after a bare dot (`1.foo`; the dot is then left out here).
  function numberAt(k) {
    const text = matchAt(NUMBER, k)[0];
    const end = k + text.length;
    const next = charAt(end);
    if (text.endsWith(".") && next && (next === "«" || ID_FIRST.test(next))) {
      // `{ p with 1.foo := 3 }`: where a field is updated, Lean goes on to try a field index.
      const known = problems.length;
      const name = identifier(end);
      problems.length = known;
      return { end: end - 1, broken: !matchAt(ASSIGNS, name.end) };
    }
    return { end, broken: BROKEN_DIGITS.test(text) || (/[eE]/.test(next) && /^[0-9_.]+$/.test(text)) };
  }

  // Reads the number at k and returns where to go on. After the dot of `x.1` or `x |>.1` Lean reads
  // a field index: digits only, so `p.1.2` has two of them, and `p.1e5'` and `p.1_'` go on with a
  // name. In valid code of core Lean a digit directly after a dot is nothing else, but a longer
  // token can end in that dot.
  function number(k) {
    const { end, broken } = numberAt(k);
    const digits = k + matchAt(DIGITS, k)[0].length;
    const before = sp ? undefined : tokens[tokens.length - 1];
    const upTo = (stop) => {
      push("num", k, stop);
      return stop;
    };
    if (isSymbol(before, "#")) {
      // `#15ef` is one token as an anchor of `grind`, and in other code nothing that Lean can read.
      const stop = k + matchAt(HEX_DIGITS, k)[0].length;
      if (stop > end && src[stop - 1] !== "_" && (!ID_REST.test(charAt(stop)) || (endsAnchor(stop) && decide(k)))) return upTo(stop);
    }
    const index = isSymbol(before, ".") || isSymbol(before, "|>.");
    if (index && (meets(digits, end) || !decide(k))) {
      if (src[k] === "0") problem("malformed number", k); // there is no field 0
      return upTo(digits);
    }
    if (!index && src[k] !== "0" && !meetsPath(digits, end) && decide(k)) return fieldPath(k, digits);
    if (broken) problem("malformed number", k);
    return upTo(end);
  }

  // Can what stands at k follow the hexadecimal digits of an anchor directly?
  const endsAnchor = (k) => matchAt(COMMAND_WORD, k) || matchAt(CHARACTER, k) || (src[k] === "r" && rawStringStart(k + 1) >= 0);

  // Where Lean updates a field, it reads a path of field indices and names: `1`, `.`, `2` and `e5'`
  // in `{ p with 1.2e5' := f }`. Such a path matters only if a name in it goes on after the end of
  // the number. (`1e+5` and `1.0` are no paths: there is no name with a sign, and no field 0.)
  function meetsPath(digits, end) {
    let at = digits;
    for (let m; at < end && src[at] === "." && (m = matchAt(FIELD_INDEX, at + 1));) at += 1 + m[0].length;
    if (at < end && src[at] === ".") at += 1;
    if (at < end && ID_FIRST.test(charAt(at))) while (at <= end && ID_REST.test(charAt(at))) at += charAt(at).length;
    return at <= end;
  }

  // Pushes the indices of the path at k, and the name if it comes after a dot. After an index the
  // name is left to the main loop, which never cuts a name directly after a number.
  function fieldPath(k, digits) {
    let at = digits;
    push("num", k, at);
    while (src[at] === ".") {
      const m = matchAt(FIELD_INDEX, at + 1);
      if (!m && !ID_FIRST.test(charAt(at + 1))) break;
      push("sym", at, at + 1);
      const name = m ? undefined : identifier(at + 1);
      const stop = m ? at + 1 + m[0].length : name.end;
      push(m ? "num" : "id", at + 1, stop, name && { n: name.n, q: name.q });
      at = stop;
      if (name) break;
    }
    return at;
  }

  // A field index ends at `digits`, a number at `end`. If the tokens after the index end at `end` too,
  // or if a place of its own comes before they do, there is nothing to decide at the index.
  function meets(digits, end) {
    if (digits === end) return true;
    if (src[digits] !== ".") return false;
    // `1.2` is also `1`, `.`, `2`, and the 2 is a place. `1.e5` is also `1`, `.`, `e5`, and that name
    // can be cut. `1.e+5` is also `1`, `.`, `e`, `+`, `5`, which ends elsewhere in `1.e+5e5`.
    const signed = /[eE]/.test(src[digits + 1] || "") && /[+-]/.test(src[digits + 2] || "");
    return !signed || numberAt(digits + 3).end === end;
  }

  // Does the string literal that starts here hold code in this reading?
  function holdsCode() {
    const at = tokens.length - 1;
    const prev = tokens[at];
    const dot = tokens[at - 1];
    // After a dot the name is a field or a function, not syntax: `x |>.s! "{"`, `(·.s! "{")`.
    const dotted = isSymbol(dot, ".") || isSymbol(dot, "|>.");
    const head = prev !== undefined && prev.t === "id" && !prev.q && !dotted ? prev.v : "";
    // `≃s!"{"` need not hold the name `s!`: a token that starts at the symbol can end in the `s`.
    if (head && !sp && sure.has(head) && !follows(prev, dot)) return true;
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
        } else if (!matchAt(ESCAPE, k + 1)) problem("invalid escape sequence in a string", k);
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

  // If `#`s and a `"` start at k, as after the `r` of a raw string: the offset of that quote, else -1.
  function rawStringStart(k) {
    while (src[k] === "#") k += 1;
    return src[k] === '"' ? k : -1;
  }

  // End of the raw string whose text starts at k: after the first `"` that `hashes` `#` follow.
  // Every character is looked at once, however many `#` there are.
  function rawStringEnd(k, hashes) {
    for (;;) {
      const quote = src.indexOf('"', k);
      if (quote < 0) return -1;
      let n = 0;
      while (n < hashes && src[quote + 1 + n] === "#") n += 1;
      if (n === hashes) return quote + 1 + hashes;
      k = quote + 1 + n;
    }
  }

  // With `cuts` the name comes directly after a symbol, and a token that starts at that symbol may
  // end inside the name. The reading decides at each place where the rest would start a character
  // literal, and at a last `r` that would start a raw string.
  function identifier(start, cuts = false) {
    let k = start;
    const parts = [];
    let q = false;
    const done = () => {
      if (parts.length > 1 && parts[0] === "_root_") parts.shift();
      return { end: k, n: parts.join("."), q };
    };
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
        while (k < src.length && ID_REST.test(charAt(k))) {
          if (cuts && src[k] === "'" && src[k + 1] !== "'" && matchAt(CHARACTER, k) && decide(k)) {
            parts.push(src.slice(from, k));
            return done();
          }
          k += charAt(k).length;
        }
        // After this cut the next character is the `r`, so the loop ends below.
        if (cuts && k - from > 1 && src[k - 1] === "r" && rawStringStart(k) >= 0 && decide(k - 1)) k -= 1;
        parts.push(src.slice(from, k));
      }
      const next = charAt(k + 1);
      if (src[k] === "." && next && (next === "«" || ID_FIRST.test(next))) k += 1;
      else break;
    }
    return done();
  }

  while (i < src.length) {
    const c = charAt(i);
    if (/\s/.test(c)) {
      if (c === "\n") nl = true;
      sp = true;
      i += 1;
      continue;
    }
    // Lean looks for a comment only where a token has ended, and a token of the file can end in
    // the `-` or `/` that seems to open one.
    const marker = (c === "-" || c === "/") && src[i + 1] === "-";
    if (marker && !(open && glued(true))) {
      let end = c === "/" ? comment(i) : src.indexOf("\n", i);
      if (end < 0) end = src.length;
      comments.push([i, end]);
      if (c === "/" && src.slice(i, end).includes("\n")) nl = true;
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
      const m = matchAt(CHARACTER, i);
      if (m && !glued()) {
        push("char", i, i + m[0].length);
        i += m[0].length;
        continue;
      }
    }
    if (c >= "0" && c <= "9") {
      i = number(i);
      continue;
    }
    if (c === "r") {
      const quote = rawStringStart(i + 1);
      // After a dot Lean reads a field name, and after another symbol the `r` can be the end of
      // an operator (`≃r` in Mathlib): then `r"\"` is a name and a string that goes on.
      if (quote >= 0 && !glued()) {
        const end = rawStringEnd(quote + 1, quote - i - 1);
        if (end < 0) problem("unterminated string", i);
        spans.push([i, end]);
        push("str", i, end < 0 ? src.length : end);
        i = end < 0 ? src.length : end;
        continue;
      }
    }
    const tick = c === "`" && (src[i + 1] === "«" || ID_FIRST.test(charAt(i + 1)));
    if (c === "#") {
      const hex = matchAt(HEX_DIGITS, i + 1);
      if (hex && !/[0-9_]/.test(src[i + 1]) && matchAt(COMMAND_WORD, i + 1 + hex[0].length) && decide(i)) {
        push("sym", i, i + 1);
        push("num", i + 1, i + 1 + hex[0].length);
        i += 1 + hex[0].length;
        continue;
      }
      // Anything else after `#` is an operator (`0#w`, `#s`), unless it starts a line like a command
      // from an imported module (`#find`). Where the name of that command ends is not known here:
      // `#lintr"\"` can be `#lint` and a raw string. So it is read like a name after a symbol.
      const m = matchAt(HASH_COMMAND, i);
      const atLineStart = (i === 0 || src[i - 1] === "\n") && (!tokens.length || endsTerm(tokens[tokens.length - 1]));
      const raw = src[i + 1] === "r" && rawStringStart(i + 2) >= 0; // `#` and a raw string
      const end = m ? i + m[0].length : atLineStart && !raw && /[a-z]/.test(src[i + 1] || "") ? identifier(i + 1, true).end : i;
      if (end > i) {
        push("id", i, end, { n: src.slice(i, end) });
        i = end;
        continue;
      }
    }
    if (tick || c === "«" || ID_FIRST.test(c)) {
      const id = identifier(tick ? i + 1 : i, !tick && follows({ sp }, tokens[tokens.length - 1]));
      push(tick ? "name" : "id", i, id.end, { n: id.n, q: id.q });
      // From here on quotes and comment markers can be text of an HTML page. The tags of ProofWidgets
      // are syntax only in files that name its namespace `ProofWidgets.Jsx`.
      if (!tick && ((!id.q && /html$/.test(id.n) && src[id.end] === "%") || id.n.split(".").includes("Jsx"))) problem("text that Lean reads as HTML", i);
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
    // A comment marker that a longer token may hold is read one character at a time.
    let symbol = (!marker && SYMBOLS.find((x) => src.startsWith(x, i))) || c;
    // `=<<--`: the token before can end in the first character, and then a comment starts.
    if (src[i + 2] === "-" && HOLDS_MARKER.has(symbol) && glued(open)) symbol = c;
    push("sym", i, i + symbol.length);
    i += symbol.length;
  }
  if (interpolation.length) problem("unterminated string", src.length);
  return { source: src, tokens, comments, problems, spans, forks };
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
