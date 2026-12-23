import Lean
open Lean
def decoy : MacroM Syntax := `(command| theorem t : (1 : Nat) = 2 := by decide)
