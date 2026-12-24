structure P where
  x : Nat
instance : LE P := ⟨fun a _ => a.x = a.x⟩
def full : LE P := ⟨fun a b => a.x ≤ b.x⟩
theorem T : ∀ a b : P, a ≤ b := fun _ _ => rfl
