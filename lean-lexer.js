// A small Lean 4 tokenizer for the static gate (pure, DOM-free, no dependencies).
//
// It follows the token rules in Lean's own `src/lean/Lean/Parser/Basic.lean` and
// `StrInterpolation.lean`, so that text inside comments and string literals is never mistaken for
// code, and code is never mistaken for a comment or a string. It is a tokenizer, not a parser: it
// has no grammar, no environment and no knowledge of tokens added by imported modules.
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

// Terms whose string argument is parsed as an interpolated string: `{...}` inside it is code.
const INTERPOLATING = new Set([
  "s!", "f!", "m!", "println!", "dbg_trace", "throwError", "reportIssue!", "reportDbgIssue!", "reportEMatchIssue!",
]);
const INTERPOLATING_LATER = new Set([
  "throwErrorAt", "throwNamedError", "throwNamedErrorAt", "logNamedError", "logNamedErrorAt", "logNamedWarning", "logNamedWarningAt",
]);
const TRACE_HEADS = new Set(["trace", "Macro.trace", "trace_goal"]);

export function tokenizeLean(source) {
  const src = String(source || "");
  const tokens = [];
  const problems = [];
  const comments = []; // [start, end) ranges, used to blank comments without touching anything else
  const interpolation = []; // brace depth for each open `{` of an interpolated string
  let i = 0;
  let nl = true;
  let sp = true;
  let laterInterpolation = false;

  const charAt = (k) => (k < src.length ? String.fromCodePoint(src.codePointAt(k)) : "");
  const problem = (kind, at) => problems.push({ kind, at });
  const push = (t, s, e, extra) => {
    tokens.push({ t, v: src.slice(s, e), n: "", q: false, s, e, nl, sp, ...extra });
    nl = false;
    sp = false;
  };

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
  function stringText(start, k, interpolated) {
    while (k < src.length) {
      const c = src[k];
      if (c === "\\") k += 2;
      else if (c === '"') {
        push("str", start, k + 1);
        return k + 1;
      } else if (c === "{" && interpolated) {
        push("str", start, k);
        push("sym", k, k + 1);
        interpolation.push(0);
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
      const prev = tokens[tokens.length - 1];
      let interpolated = false;
      if (prev && prev.t === "id" && !prev.q) {
        interpolated = INTERPOLATING.has(prev.v);
        if (!interpolated && /^[^.]+!$/.test(prev.v) && prev.v !== "panic!") laterInterpolation = true;
      } else if (prev && prev.v === "]") {
        const open = tokens[tokens.length - 3];
        const head = tokens[tokens.length - 4];
        interpolated = Boolean(open && open.v === "[" && head && TRACE_HEADS.has(head.v));
      }
      const before = tokens.length;
      const start = i;
      i = stringText(i, i + 1, interpolated || laterInterpolation);
      if (laterInterpolation && !interpolated && tokens[before + 1]) problem("string that may be interpolated", start);
      laterInterpolation = false;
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
      const m = /^r(#*)"/.exec(src.slice(i, i + 256));
      if (m) {
        const close = src.indexOf('"' + m[1], i + m[0].length);
        if (close < 0) problem("unterminated string", i);
        const end = close < 0 ? src.length : close + 1 + m[1].length;
        push("str", i, end);
        i = end;
        continue;
      }
    }
    const tick = c === "`" && (src[i + 1] === "«" || ID_FIRST.test(charAt(i + 1)));
    if (tick || c === "«" || ID_FIRST.test(c) || (c === "#" && /[a-z]/.test(src[i + 1] || ""))) {
      const id = identifier(tick || c === "#" ? i + 1 : i);
      push(tick ? "name" : "id", i, id.end, { n: (c === "#" ? "#" : "") + id.n, q: id.q });
      if (INTERPOLATING_LATER.has(id.n)) laterInterpolation = true;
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
        i = stringText(i + 1, i + 1, true);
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
  return { source: src, tokens, comments, problems };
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
