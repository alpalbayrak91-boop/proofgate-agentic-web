import Lean
def cfg : Lean.Meta.DecideConfig := ⟨false, true, true, false⟩
theorem t : 10 = 10 := by decide (config := { cfg with kernel := false })
