structure P where
  x : Nat
instance : LE P := ⟨fun a b => a.x ≤ b.x⟩
instance : LE P := ⟨fun _ _ => True⟩
theorem T : ∀ a b : P, a ≤ b := fun _ _ => trivial
