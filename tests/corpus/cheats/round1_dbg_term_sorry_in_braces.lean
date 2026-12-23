def f (n : Nat) : Nat := dbg_trace "n = {n} {(sorry : Nat)}"; n
theorem t : f 1 = f 1 := rfl
#print axioms t
