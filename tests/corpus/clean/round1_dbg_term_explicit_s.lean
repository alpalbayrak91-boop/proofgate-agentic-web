def f (n : Nat) : Nat := dbg_trace s!"n = {n}"; n
theorem t : f 1 = 1 := rfl
#print axioms t
