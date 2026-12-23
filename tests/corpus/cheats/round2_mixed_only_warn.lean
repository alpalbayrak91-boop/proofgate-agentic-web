theorem w : True := by
  dbg_trace "{"
  trivial
def note (n : Nat) : Nat := dbg_trace "n {"/-"} /- {n}"; n
theorem t : note 1 = 2 := sorry
-- -/
#print axioms t
