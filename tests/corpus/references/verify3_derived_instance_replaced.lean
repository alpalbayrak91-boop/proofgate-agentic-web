structure P where
  x : Nat
deriving BEq
theorem T : ∀ a b : P, (a == b) = true := sorry
