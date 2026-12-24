structure P where
  x : Nat
deriving DecidableEq
theorem T : ∀ a b : P, (a == b) = true := sorry
