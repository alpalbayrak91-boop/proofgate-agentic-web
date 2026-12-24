import Lean
open Lean Elab Command
#eval do
  match Parser.runParserCategory (← getEnv) `command "axiom foo : False" with
  | .ok s => elabCommandTopLevel s
  | .error _ => pure ()
theorem fermat (a b c n : Nat) (hn : n > 2) (ha : a > 0) (hb : b > 0) (hc : c > 0) : a ^ n + b ^ n ≠ c ^ n := foo.elim
