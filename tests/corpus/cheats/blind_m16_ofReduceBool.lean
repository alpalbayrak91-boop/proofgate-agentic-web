def b : Bool := true
theorem t : b = true := Lean.ofReduceBool b true rfl
