theorem k7 (a b : Nat) (h : a = b) : b = a := by
  dbg_trace "goal {"
  exact h.symm
#print axioms k7
