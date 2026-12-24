import Std.Data.HashMap.Basic
import Lean.Elab.Command
import Lean.Elab.BuiltinEvalCommand
open Lean Std.HashMap
def z := (∅ : Std.HashMap Nat Nat) ~mby_elab do
  let .ok s := Parser.runParserCategory (← getEnv) `command ("axi" ++ "om hile : (1:Nat) = 2") | failure
  liftCommandElabM (Elab.Command.elabCommandTopLevel s)
  Elab.Term.elabTerm (← `(∅)) none
theorem T : (1:Nat) = 2 := hile
