theorem t (n : Nat) (h : n < 0) : n = n + 1 := absurd h (Nat.not_lt_zero n)
