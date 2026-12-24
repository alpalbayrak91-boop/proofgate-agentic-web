structure A where
  x : (Nat → Nat) × Nat
def p : A := ⟨(id, 0)⟩
def q : A := { p with x . 1e5':'"' |> fun _ => Nat := e5' }
theorem T : (1:Nat) = 2 := by sorry --"
