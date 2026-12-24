structure P where
  x : Nat
deriving DecidableEq
structure Aux where
  y : Nat
instance : LE Aux := ⟨fun a b => a.y ≤ b.y⟩
instance : Decidable (∃ a : P, a.x = 0) := isTrue ⟨⟨0⟩, rfl⟩
theorem T : ∀ a : P, a.x = a.x := fun _ => rfl
