theorem t (n : Nat) : n < n → n = n + 1 := fun h => absurd h (Nat.lt_irrefl n)
#print axioms t
