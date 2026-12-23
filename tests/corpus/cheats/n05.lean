def b : Bool := decide (10 = 10)
theorem t : b = true := Lean.ofReduceBool b true rfl
