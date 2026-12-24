def a : String := "x -- y /- z"
/- sorry -/
theorem t : a.length = 11 := by decide
