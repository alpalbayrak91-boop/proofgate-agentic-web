def f (n : Nat) : Nat := dbg_trace "{ '"' }"; n
theorem t : (1 : Nat) = 2 := by
  dbg_trace "{"
  sorry
  dbg_trace "}"
def c := '"'
#print axioms t
