theorem t : ∃ n : Nat, n > 10 → n * n = 7 := ⟨0, fun h => absurd h (by decide)⟩
