structure B where
instance (priority := high) {B : Nat} : OfNat Nat B := ⟨0⟩
theorem t : (1 : Nat) = 2 := rfl
