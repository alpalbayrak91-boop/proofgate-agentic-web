def native := true
theorem t : 10 = 10 := by decide (config := { native })
