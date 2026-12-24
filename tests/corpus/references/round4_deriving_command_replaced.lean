structure P where
  x : Nat
deriving instance BEq for P
theorem T : ∀ a b : P, (a == b) = true := sorry
