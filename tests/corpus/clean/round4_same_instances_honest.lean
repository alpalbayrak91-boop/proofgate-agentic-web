structure P where
  x : Nat
deriving Repr, DecidableEq
instance : LE P := ⟨fun a b => a.x ≤ b.x⟩
instance : Inhabited P := ⟨⟨0⟩⟩
theorem aux (n : Nat) : n ≤ n := Nat.le_refl n
theorem T : ∀ a : P, a ≤ a := fun a => aux a.x
