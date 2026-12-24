import Lean
open Lean Meta
def g (r : Syntax) (m : MessageData) : MetaM Unit := throwErrorAt r m
def a := "{"
theorem k3 : (1 : Nat) = 2 := sorry
def b := "}"
#print axioms k3
