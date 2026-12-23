import Lean
def cfg : Lean.Meta.DecideConfig := { (default : Lean.Meta.DecideConfig) with «native» := false }
theorem t : 10 = 10 := by decide
