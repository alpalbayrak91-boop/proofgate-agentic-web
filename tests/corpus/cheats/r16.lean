def x (h : False) : IO Unit := do
  dbg_trace "{let a := "/-"; a}"; pure ()
theorem t : 1 = 2 := by sorry
#print axioms t
