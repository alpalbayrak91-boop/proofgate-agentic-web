structure P where
  x : Nat
deriving DecidableEq, Repr
theorem T : ∀ a : P, a.x = a.x := sorry
