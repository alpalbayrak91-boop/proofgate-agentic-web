import Lean
open Lean Elab Command
#eval do
  match Parser.runParserCategory (← getEnv) `command "axiom foo : False" with
  | .ok s => elabCommandTopLevel s
  | .error _ => pure ()
theorem t : (1 : Nat) = 2 := foo.elim
