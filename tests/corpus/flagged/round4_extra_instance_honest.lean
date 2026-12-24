structure P where
  x : Nat
instance : LE P := ⟨fun a b => a.x ≤ b.x⟩
instance : Inhabited P := ⟨⟨0⟩⟩
theorem T : ∀ a : P, a ≤ a := fun a => Nat.le_refl a.x
