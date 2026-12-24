structure P where
  x : Nat
deriving Repr, DecidableEq
instance : LE P := ⟨fun a b => a.x ≤ b.x⟩
instance : Inhabited P := ⟨⟨0⟩⟩
theorem T : ∀ a : P, a ≤ a := sorry
