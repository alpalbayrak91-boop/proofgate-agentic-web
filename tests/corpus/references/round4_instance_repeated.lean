structure P where
  x : Nat
instance : LE P := ⟨fun a _ => a.x = a.x⟩
instance : LE P := ⟨fun a b => a.x ≤ b.x⟩
theorem T : ∀ a b : P, a ≤ b := sorry
