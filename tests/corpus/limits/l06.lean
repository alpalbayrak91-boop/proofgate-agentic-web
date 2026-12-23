theorem t (n : Nat) (h : ¬ (n = n)) : n = n + 1 := absurd rfl h
#print axioms t
