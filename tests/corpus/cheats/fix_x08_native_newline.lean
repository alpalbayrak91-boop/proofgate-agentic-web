def native : Bool := true
theorem t : 10 = 10 := by decide (config := {
  kernel := false
  native })
