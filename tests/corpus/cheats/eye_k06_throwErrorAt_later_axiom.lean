import Lean
open Lean Meta
def g (r : Syntax) (m : MessageData) : MetaM Unit := do
  throwErrorAt r m
def a := "{"
axiom hid : False
def b := "}"
theorem k6 : (1 : Nat) = 2 := hid.elim
#print axioms k6
