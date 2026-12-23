theorem admissible (p : Prop) (h : p) : p := h
structure Axiomatic where
  sorryCount : Nat := 0
theorem stop_time : True := by
  have unsafe_free : True := trivial
  exact unsafe_free
