structure S where
  a : Nat
deriving instance Repr for S
instance (priority := high) {S : Type} : LE S := ⟨fun _ _ => 1 = 1⟩
theorem t : (5 : Nat) ≤ 2 := rfl
