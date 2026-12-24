structure P where
  x : Nat
instance : LE P := ⟨fun a b => a.x ≤ b.x⟩
theorem T : ∀ a : P, a ≤ a := sorry
