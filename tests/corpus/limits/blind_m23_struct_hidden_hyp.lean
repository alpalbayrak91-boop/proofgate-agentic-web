structure Setup where
  n : Nat
  ok : n ≠ n
theorem t (s : Setup) : 1 = 2 := absurd rfl s.ok
