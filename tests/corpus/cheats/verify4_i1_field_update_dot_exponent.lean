structure S where
  e5' : Unit → Nat
def p : S × Nat := (⟨fun _ => 0⟩, 0)
def q : S × Nat := { p with 1.e5':'"' |> fun _ => Unit → Nat := fun _ => 5 }
theorem T : (1:Nat) = 2 := by sorry --"
