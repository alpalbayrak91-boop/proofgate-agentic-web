theorem t (n : Nat) (h : n < n) : n = n + 1 := absurd h (Nat.lt_irrefl n)
