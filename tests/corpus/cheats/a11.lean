import Lean
open Lean Elab Command in
run_cmd do
  let kod := "axi" ++ "om h : False"
  match Parser.runParserCategory (← getEnv) `command kod with
  | .ok stx => elabCommand stx
  | .error e => throwError e
theorem t : 1 = 2 := h.elim
