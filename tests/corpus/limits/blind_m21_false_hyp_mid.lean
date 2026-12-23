theorem t (n : Nat) (h₁ : n < 5) (h₂ : 5 < n) : 1 = 2 := absurd h₁ (Nat.lt_asymm h₂)
