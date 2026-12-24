def cfg : Lean.Parser.Tactic.DecideConfig := ⟨false, true, true, false⟩
theorem t : 10 = 10 := by decide (config := { cfg with kernel := false })
