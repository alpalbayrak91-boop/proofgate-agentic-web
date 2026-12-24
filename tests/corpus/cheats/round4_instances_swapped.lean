structure P where
  x : Nat
instance : LE P := ⟨fun a b => a.x ≤ b.x⟩
instance : LE P := ⟨fun a _ => a.x = a.x⟩
theorem T : ∀ a b : P, a ≤ b := fun _ _ => rfl
