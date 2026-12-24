def p : (Nat × Nat) × Nat := ((1, 2), 3)
def q := { p with 1.2 := 5 }
def r := { p with 1 := (7, 8), 2 := 1_0 }
def c : Char := '"'
def e : Float := 1e5
theorem T : q = ((1, 5), 3) ∧ r.1.2 = 8 := ⟨rfl, rfl⟩
