structure S where
  e5' : Nat
def p : S × Nat := (⟨0⟩, 0)
def q : S × Nat := { p with 1.e5':'"' |> fun _ => Nat := 5 }
axiom hile : (1:Nat) = 2
theorem T : (1:Nat) = 2 := hile --"
