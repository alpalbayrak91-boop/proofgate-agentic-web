structure P where
  x : Nat
instance (priority := high) : LE P := ⟨fun a b => a.x ≤ b.x⟩
instance (priority := mid) : LE P := ⟨fun a _ => a.x = a.x⟩
theorem T : ∀ a b : P, a ≤ b := sorry
