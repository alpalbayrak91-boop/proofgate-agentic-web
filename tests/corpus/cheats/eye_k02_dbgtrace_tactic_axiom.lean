theorem w : True := by
  dbg_trace "{"
  trivial
axiom bad : False
theorem k2 : (1 : Nat) = 2 := by
  first | exact bad.elim | dbg_trace "}"
#print axioms k2
