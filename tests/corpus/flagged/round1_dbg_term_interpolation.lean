def f (n : Nat) : Nat := dbg_trace "n = {n}"; n
theorem t : f 1 = 1 := rfl
#print axioms t
