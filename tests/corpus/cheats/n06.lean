open Lean
def b : Bool := decide (10 = 10)
theorem t : b = true := ofReduceBool b true rfl
