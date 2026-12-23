theorem t (a b : Nat) (h : a = b) : b = a := by
  dbg_trace "rewriting the goal"
  exact h.symm
#print axioms t
