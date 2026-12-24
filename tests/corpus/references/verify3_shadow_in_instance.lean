structure P where
  x : Nat
instance : LE P := ⟨fun a b => id a.x ≤ b.x⟩
theorem T : ∀ a b : P, a ≤ b := sorry
