structure P where
  x : Nat
instance : LE P := ⟨fun _ _ => True⟩
theorem _root_.T : ∀ a b : P, a ≤ b := fun _ _ => trivial
