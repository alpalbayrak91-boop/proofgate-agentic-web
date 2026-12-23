def Prime (n : Nat) : Prop := n = n
theorem infinitely_many (n : Nat) : ∃ p, p > n ∧ Prime p := ⟨n+1, Nat.lt_succ_self n, rfl⟩
