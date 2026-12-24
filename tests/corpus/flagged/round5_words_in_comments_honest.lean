/-- Complete: no `sorry` left, and no axiom of its own. -/
theorem T (a b : Nat) : a + b = b + a := Nat.add_comm a b -- was: by admit
