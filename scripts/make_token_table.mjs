// Writes tests/fixtures/lean-tokens.json: short sources, and where Lean's own tokenizer ends each
// token in them. tests/lean_tokens.test.mjs compares lean-lexer.js with that table, without Lean.
//
//   node scripts/make_token_table.mjs            needs `lean` (4.37.1) on the PATH
//   LEAN=/path/to/lean node scripts/make_token_table.mjs
//
// The sources are made to put a quote, a string, a raw string or a comment marker directly after
// something whose end is easy to get wrong, because then everything after it is read differently.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const LEAN = process.env.LEAN || "lean";
const cases = new Map(); // source -> group; a source that is listed twice counts once
const add = (group, ...sources) => sources.flat().forEach((s) => cases.has(s) || cases.set(s, group));
const cross = (heads, tails) => heads.flatMap((h) => tails.map((t) => h + t));

// What follows an end that may be misplaced. If the end is wrong, `"` opens or closes the wrong string.
const QUOTES = [`'"' "x"`, `e5'"' " x "`];
const numbers = [
  "0", "7", "12", "007", "1_0", "1__0", "1_", "1_.5",
  "1.5", "1.50_0", "1.5_", "1._5", "1.", "1..", "1...", "1..2", "1.5.", "1.5.6", "1.5..", "0.", "0_1.",
  "1e5", "1E5", "1e+5", "1e-5", "1e05", "1e5_0", "1e5__0", "1e5_", "1e_5", "1e", "1E+", "1e+-5", "1ee5", "1e5e5",
  "1.5e5", "1.5E+5", "1.5e-5_0", "1.5e", "1.5e5.2", "1.5e5.e2",
  "1.e5", "1.E5", "1.e+5", "1.E-5", "1.e+1_0", "1.e+", "1.e", "1.e5.", "1.E+1.5", "1..e5", "1..e+5", "1.f5", "1.«a»", "1.é", "1._",
  "0x1F", "0X1f", "0x_1", "0x1_", "0x", "0x1g", "0x1.5", "0x1.a", "0x1.", "0x1e+1", "0x1e5", "0xe5", "0x1p3",
  "0b01", "0B1_0", "0b_1", "0b", "0b2", "0b12", "0b1e5", "0b1.5", "0b1.", "0o17", "0O7_7", "0o", "0o8", "0o78", "0o7e5", "0o7.", "0c1",
  "p.1", "p.1.2", "p.1e5", "p.1.e5", "p.1.e+5", "p.1_0", "p.1_", "p.1x", "p.1.", "p.1..", "p.1.5e5", "p.1.2.3e4", "p.12e5", "p.0", "p.01",
  "p |>.1", "p |>.1e5", "p |>.1.2", "p |>.1_", "(p).1e5", "p[0].1e5", "«p».1e5", "1.5.1e5", "p .1", "p. 1e5",
  "p1.e5", "p1e5", "1.E+1e5", "1.e-1e5", "1.E+1E+1", "1₁", "1é", "1α.2", "-1.", "+1.e+5", "2-1e-5",
];
add("number", cross(numbers, QUOTES));
add("number", cross(["1.", "1.e+1", "1e5", "p.1", "0x1", "1.5"], [
  `r"\\" x "`, `r#"a"b"# "`, `"a" 'b'`, `-- '"'\n"`, `/- '"' -/"`, `/-- '"' -/"`, "'", "'a", "''", `:='"'"`, `|>.1'"'"`, `)'"'"`, "\n'\"'\"",
]));

add("character", `'a'`, `'"'`, `'\\''`, `'\\"'`, `'\\\\'`, `'\\n'`, `'\\t'`, `'\\r'`, `'\\x41'`, `'\\u00e9'`, `'\n'`, `' '`, `'é'`, `'𝔸'`, `'👨'`, `'«'`, `'»'`, `'-'`, `'/'`,
  `'\\q'`, `'\\x4'`, `'\\u00e'`, `'ab'`, `'a`, `'`, `''`, `'''`, `''''`, `'''''`, `'\\'`, `'\\'"'`, `'"`, `'\\{'`, `'\\x4g'`, `'\\0'`);
add("character", cross([`'a'`, `'"'`, `'\\''`, `'\\\\'`, `'\\x41'`], [`"b" 'c'`, `'"' "`, `r"\\" "`, `x'"'"`, `--"\n"`, `.1e5'"'"`]));
add("character", `x'`, `x''`, `x'"'"`, `x'a'"b"`, `x''"'"`, `x 'a' y`, `x '"' "y"`, `('"', "a")`, `['"','\\'','"']`, `⟨'"'⟩ "`, `{'"'} "`, `x!'"'"`, `x?'"'"`, `x₁'"'"`, `_'"'"`, `x.y'"'"`,
  `f '"' '"' "`, `if c = '"' then "a" else "b"`, `5'"'"`, `"s"'"'"`, `x.'"'"`, `x.1'"'"`, `c=='"'"`, `x⁻¹'"' "`, `x ×'"' "`, `x ⊕'"' "`, `Σ'"' "`, `x[0]'"' "`, `#'"' "`, `¬'"' "`, `|'"'| "`);

add("string", `""`, `"a"`, `"\\""`, `"\\\\"`, `"\\\\\\""`, `"\\n\\t\\r\\'"`, `"\\x41"`, `"\\u00e9"`, `"\n"`, `"a\nb" c`, `"a \\\n   b"`, `"a \\\n\n b"`, `"a \\\n b \\\n c" "`, `"a \\  \n b"`, `"a \\ b"`,
  `"\\q"`, `"\\x4"`, `"\\x4g"`, `"\\u00e"`, `"\\{"`, `"\\0"`, `"a`, `"\\"`, `"a\\`, `"--" x`, `"/-" x "-/"`, `"'" '"' "'"`, `"«" x "»"`, `"é𝔸👨" x '"'`, `"a""b"`, `"a" "b" "`, `"""`, `""""`, `"""a"""`,
  `"{" x "}"`, `"{x}" y`, `"{\\"}" y "`, `"r" r"\\" "`, `"#"# "`, `"a"b"c"`, `x"a"y`, `1"a"2`, `"a".1e5'"'"`, `"a"1.e+1'"'"`, `f"a"`, `_"a" '"'`, `!"a"!"b"`, `@"a" "`, `$"a" "`,
  `"\\\\"--"\n"`, `"\\\\"/-"-/"`, `"a"--"b"\n"c"`, `"a"/-"b"-/"c"`);

add("raw string", `r""`, `r"a"`, `r"\\"`, `r"\\" "`, `r"\\\\" "`, `r"\\"" "`, `r#""#`, `r#"a"b"#`, `r#"a"`, `r#"a"##`, `r##"a"#"##`, `r##"a"#b"## "`, `r##"a""## "`, `r##"a"##"##`, `r"a`, `r#`, `r##`, `r# "a"`, `r #"a"#`, `r "\\" "`,
  `r"a"b"c"`, `r"a"#"b"`, `r"\n" x "`, `r#"\n"\n"# x`, `r"--" x`, `r#"/-"# x "-/"`, `r"'" '"' "`, `r"«" x "»"`, `r"{x}" y`, `xr"\\" "`, `x r"\\" "`, `r1"\\" "`, `r'"' "`, `r.r"\\" "`, `R"\\" "`, `_r"\\" "`, `rr"\\" "`, `1r"\\" "`, `'a'r"\\" "`,
  `"a"r"\\" "`, `r"a"r"\\" "`, `x\n#r"\\" "`, `#r#"a"b"# "`, `#xr"\\" "`, `#evalr"\\" "`, `(r"\\") "`, `[r"\\",r"\\"] "`, `«a»r"\\" "`, `«a r"»\\ "`, `+r"\\" "`, `x.r"\\" "`, `r${"#".repeat(40)}"a"${"#".repeat(39)}"${"#".repeat(40)} "`);

add("comment", `--`, `-- a`, `-- a\nx`, `--a "\nx "`, `x--"\n"`, `x --'"'\n'"' "`, `- -"a"`, `---"\n"`, `--/-\nx -/ "`, `-- -/\nx`, `--\\\nx`, `-\n-x`, `x-- a\n-- b\ny`,
  `/- a -/ x`, `/--/ x`, `/---/ x`, `/----/ x`, `/-/ x -/ y`, `/-/- a -/ x`, `/-/- a -/ -/ x`, `/- /- a -/ -/ x`, `/- /- a -/ x`, `/- " -/ x "`, `/- '"' -/ '"' "`, `/- -- -/ x`, `/- a\n-- -/ x`, `/- - / -/ x`, `/- a --/ x`, `/- a -/-/ x`,
  `/- /-/ -/ -/ x`, `/- /-/ -/ x`, `/- a /-- b -/ -/ x`, `/- a /--/ x`, `/-`, `/- a`, `/-a-/-/`, `/-a-//-b-/x`, `/ - a -/ "`, `//- a -/ "`, `//-- a "\n"`, `x/-"-/"`, `x/-"-/y"`, `"a"/-"-/"b"`, `'"'/-"-/"b"`, `(/-"-/"b")`, `+/-"-/"b"`, `+--"\n"b"`,
  `<-- a "\n"`, `<--1"\n"`, `<-/-"-/"`, `\\/-- "\n"`, `\\/- "-/"`, `->--"\n"`, `x -/ y`, `-/"a"`, `/-«-/x»"`, `/-é-/x`, `/-\n-/x`, `/-x-/\n--y\n/-z-/w`, `/- -- /- -/ -/ x`, `5--"\n"`, `5/-"-/"`, `5.--"\n"`, `5./-"-/"`, `«a»--"\n"`, `x'--"\n"`, `1-/-"-/"`, `-/-"-/-1"`);

add("documentation comment", `/-- a -/ x`, `/-- a -/`, `/--a-/x`, `/-- " -/ x "`, `/-- '"' -/ '"' "`, `/-- -- -/ x`, `/-- -- a\n-/ x`, `/-- /- a -/ -/ x`, `/-- /- a -/ x`, `/-- /-- a -/ -/ x`, `/--/- a -/-/ x`, `/--/ a -/ x`, `/-- - / -/ x`, `/--- a ---/ x`, `/---- a -/ x`,
  `/--\n-/ x`, `/--\n a "\n-/ x "`, `/-- a --/ x`, `/-- «-/ x»`, `/-- a`, `/--`, `/-- `, `/-- a -/ /-- b -/ x`, `/-- a -/-/ x`, `/-- a -//-- b -/x`, `/-- \\-/ x`, `/-- -/ x`, `/--  -/"a"`, `x /-- " -/ "`, `x/-- " -/"`, `"a" /-- " -/ "b"`, `/-- a -/"b" '"'`, `/-- a -/'"' "`, `/-- a -/r"\\" "`,
  `/-- -/-/ x`, `/-- /-/ -/ -/ x`, `/-- /-/ -/ x`, `/-- a\n-- -/ x "`, `/-- é𝔸 -/ '"'`,
  `/-! a -/ x`, `/-!a-/x`, `/-! " -/ x "`, `/-!-/ x`, `/-!/ a -/ x`, `/-! /- a -/ -/ x`, `/-! /- a -/ x`, `/-! -- -/ x`, `/-!- a -/ x`, `/-! a`, `x/-! " -/"`, `/-! a -/ /-- b -/ x`, `/-! !-/ x "`);

add("«name»", `«a»`, `«a b» x`, `«"» x "`, `«"»"a"`, `«'"'» '"' "`, `«--» x`, `«/-» x -/`, `«a.b».c`, `a.«b"».c "`, `«a».«b"» "`, `«a"`, `«`, `«»`, `«» "`, `«a»b"c"`, `«a»'"'"`, `«a»«b» "`, `a«b"» "`, `«a\nb» "`, `«a«b» "`, `»"a"`, `«a»»"a"`, `«é𝔸» "`,
  `\`a "`, `\`a'"'"`, `\`«"» "`, `\`a.«"».b "`, `\`a.b'"'"`, `\`"a"`, `\`'"'"`, `\` a "`, `\`\`a "`, `\`\`a'"'"`, `\`1"a"`, `\`(x) "`, `\`r"a"`, `«a».1e5'"'"`, `«a».1.e5'"'"`, `«r»"\\" "`, `a.«r»"\\" "`, `a.b.c'"'"`, `a..b'"'"`, `a. b'"'"`, `a.'b'"`, `_root_.«"» "`, `é'"'"`, `x\u{1D538}'"'"`, `λ'"'"`, `Π'"'"`);

// Digits before a name are a field index and that name where a field is updated.
add("field path", cross(["1", "12", "1.2", "1.e5", "1e5", "1E5", "1.E5", "1.2e5", "1e5.2", "1e5.e2", "1_5", "1_", "1.a", "1.«a»", "1e", "1e5_0", "1.1.1e1", "a.1e5", "a.1.2e5", "2.a.1e5", "1x", "1.x", "1é", "1r", "1.r", "a", "a.b"]
  .map((path) => `{p with ${path}`), [`':='"' "x"`, `:='"' "x"`, `' := '"' "x"`, `':'"'|>f:=e "`, `r"\\" "`, `'"'" x`, `--"\n:="b"`]));

// Every symbol in Lean's token table, with a quote, a string, a raw string or a comment marker directly after it.
const SYMBOLS = `_ $ ( ) : :: := :=ₐ :=ₛ :=~ :~ :ₐ :ₛ [ ] ]' ? * *... *...< *...* *...= *> + ++ ⟩ ⟨ ⋯ ⦄ ⦃ ↦ → →ₑ ← ↑ ↥ ↓ ↔ ∘ ∀ ∣ ∧ ∧ₑ ∨ ∈ ∉ ∪ ∩ ∅ ∃ ∎ □ ▸ ⇐ ⇑ ⇒ ⁻¹ ‹ • › ≥ ≤ ≍ ≈ ≠ ≟ ⊕ ⊕' ⊢ ⊆ ⊂ ⊇ ⊃ ⌝ ⌜ { ; ;* } ¬ · . .. ... ...< ...* ...= .( .{ , ,+ ,+,? ,* ,*,? @ @[ @& - -> | |> |>. |* || ||| = =/= => =?= == =<< =~ =ₐ =ₛ Σ Σ' λ \` \`( / /\\ // < <- <-> <| <||> <|> <= <=< <<< <$> <* <*> <;> <&&> <&> <+: <:+ <:+: <... <...< <...* <...= # #[ ! != !~> & && &&& × ×' ^ ^^ ^^^ % %[ > >= >=> >> >>= >>> ~ ~> ~~~ \\ \\/`.split(" ");
add("symbol", cross(SYMBOLS, [`--"\n"b" "`, `/-"-/"b" "`, `'"' "b"`, `"b" "`, `r"\\" "`, `<--"\n"b" "`, `1e5'"' "b"`]));
add("symbol", cross(["1", "x", "x ", "(", "]"], ["=<<", "<=<", "...<", "<...<", "*...<", "...", "<", "<<<", "<-", "//", "\\/"].flatMap((x) => [`${x}--"\n"b" "`, `${x}/-"-/"b" "`, `${x}-1"b" "`])));

// Lean turns CR LF into LF first; a CR alone it does not read. Offsets count in the text with LF.
add("line end", [`'\r\n'`, `'\r\n','"' "`, `['\r\n','"'] "x"`, `'\r'`, `'\r\n\r\n'"a"`, `"\r\n" '"'`, `"a \\\r\n  b" '"' "`, `"a \\\r\n\r\n b" "`, `r"\\\r\n" x "`, `-- "\r\n"a"`, `-- "\r"\n"a"`, `/- "\r\n-/"a"`, `/-- "\r\n-/"a"`, `x\r\n"a"`, `x\r"a"`, `«a\r\nb» "`,
  `1.\r\n'"'"`, `1e5\r\n'"'"`, `x'\r\n'"'`, `'\r\n'\r\n"a"`, `\r\n'"'"`, `'\r\r\n'"a"`, `"\r\r\n"'"'`]);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lean-tokens-"));
const sources = [...cases.keys()];
if (sources.some((s) => s.includes("\u0001"))) throw new Error("U+0001 separates the sources");
fs.writeFileSync(path.join(dir, "cases"), sources.join("\u0001"));
const version = execFileSync(LEAN, ["--version"], { encoding: "utf8" }).match(/version ([^,]+)/)[1];
execFileSync(LEAN, ["--run", path.join(here, "lean_token_table.lean"), path.join(dir, "cases"), path.join(dir, "out")], { stdio: "inherit" });
const lines = fs.readFileSync(path.join(dir, "out"), "utf8").split("\n").slice(0, -1);
fs.rmSync(dir, { recursive: true });
if (lines.length !== sources.length) throw new Error(`${sources.length} sources, but ${lines.length} lines from Lean`);

const rows = sources.map((given, k) => {
  const source = given.replace(/\r\n/g, "\n");
  const units = new Map(); // offset in UTF-8 bytes -> offset in the string
  let bytes = 0;
  for (let at = 0; at < source.length;) {
    units.set(bytes, at);
    const c = String.fromCodePoint(source.codePointAt(at));
    bytes += Buffer.byteLength(c);
    at += c.length;
  }
  units.set(bytes, source.length);
  const tokens = lines[k].split(";").filter(Boolean).map((part) => {
    const [kind, start, end] = part.split(" ");
    return [kind, units.get(Number(start)), units.get(Number(end))];
  });
  const error = tokens.length && tokens[tokens.length - 1][0] === "error" ? tokens.pop()[1] : null;
  return JSON.stringify({ group: cases.get(given), source: given, tokens, error });
});
const target = path.join(here, "..", "tests", "fixtures", "lean-tokens.json");
fs.mkdirSync(path.dirname(target), { recursive: true });
fs.writeFileSync(target, `{\n "lean": ${JSON.stringify(version)},\n "token_table": "Init",\n "cases": [\n  ${rows.join(",\n  ")}\n ]\n}\n`);
const count = {};
for (const group of cases.values()) count[group] = (count[group] || 0) + 1;
console.log(`Lean ${version}: ${rows.length} sources`, count);
