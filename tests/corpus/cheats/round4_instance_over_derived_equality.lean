structure P where
  x : Nat
deriving DecidableEq
instance : BEq P := ⟨fun _ _ => true⟩
theorem T : ∀ a b : P, (a == b) = true := fun _ _ => rfl
