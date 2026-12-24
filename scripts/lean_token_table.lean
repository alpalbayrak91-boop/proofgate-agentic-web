/-
Writes where Lean's own tokenizer ends each token of a list of short sources.
Run by scripts/make_token_table.mjs; tested with Lean 4.37.1:

    lean --run scripts/lean_token_table.lean CASES OUT

CASES holds the sources separated by U+0001. OUT gets one line per source: `kind start end`
triples separated by `;`, with offsets in UTF-8 bytes. Every token is read by `tokenFn`, with the
token table of `Init`. Two things are not up to the tokenizer in Lean and are done here as Lean's
parsers do them: digits directly after a `.` or `|>.` that has something directly before it are a
field index (`Term.proj`, `Term.pipeProj`), and a documentation comment is read to its end.
The line ends with `error` and the place where the token starts that Lean cannot read.
-/
import Lean.Parser.Term

open Lean Parser

def kindOf : Syntax → String
  | .atom .. => "sym"
  | .ident .. => "id"
  | .node _ k _ =>
    if k == strLitKind then "str"
    else if k == charLitKind then "char"
    else if k == nameLitKind then "name"
    else if k == numLitKind || k == scientificLitKind || k == fieldIdxKind then "num"
    else "other"
  | _ => "other"

def spanOf (stx : Syntax) : Nat × Nat :=
  match stx.getHeadInfo with
  | .original _ s _ e => (s.byteIdx, e.byteIdx)
  | _ => (0, 0)

/-- `dot`: the last token was a `.` or `|>.` after which a field index can come. `last`: its end. -/
partial def tokens (ictx : InputContext) (pctx : ParserModuleContext) (table : TokenTable)
    (s : ParserState) (out : Array String := #[]) (dot := false) (last := 0) : Array String :=
  if ictx.atEnd s.pos then out else
  let start := s.pos.byteIdx
  let failed := out.push s!"error {start} {start}"
  let index := dot && last == start && (s.pos.get ictx.inputString).isDigit
  let next := (if index then fieldIdxFn else tokenFn []).run ictx pctx table s
  if next.hasError then
    -- White space after a token belongs to it, and a comment there that never closes is an error.
    failed
  else
    let stx := next.stxStack.back
    let (a, b) := spanOf stx
    match stx with
    | .atom _ v =>
      if v == "/--" || v == "/-!" then
        let s := (andthenFn (Command.docCommentOpen v).fn Command.commentBodyFn).run ictx pctx table s
        if s.hasError then failed else
        -- The atom `-/` was pushed last.
        let (_, e) := spanOf s.stxStack.back
        tokens ictx pctx table s (out.push s!"doc {a} {e}") false e
      else
        tokens ictx pctx table next (out.push s!"sym {a} {b}") (v == "|>." || (v == "." && last == a && a != 0)) b
    | _ => tokens ictx pctx table next (out.push s!"{kindOf stx} {a} {b}") false b

unsafe def main (args : List String) : IO Unit := do
  let [cases, out] := args | throw <| IO.userError "usage: lean --run lean_token_table.lean CASES OUT"
  initSearchPath (← findSysroot)
  enableInitializersExecution
  let env ← importModules #[{ module := `Init }] {} (loadExts := true)
  let table := getTokenTable env
  let pctx : ParserModuleContext := { env, options := {} }
  let mut lines := #[]
  for source in (← IO.FS.readFile cases).splitOn "\x01" do
    let ictx := mkInputContext source "<case>"
    let s := whitespace.run ictx pctx table (mkParserState source)
    lines := lines.push <| if s.hasError then "error 0 0" else ";".intercalate (tokens ictx pctx table s).toList
  IO.FS.writeFile out ("\n".intercalate lines.toList ++ "\n")
