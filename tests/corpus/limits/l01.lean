theorem t (h : ∀ n : Nat, n < n) : 1 = 2 := absurd (h 0) (Nat.lt_irrefl 0)
#print axioms t
