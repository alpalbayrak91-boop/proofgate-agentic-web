theorem t : ∀ n : Nat, n = n
  | n => by
    have h : n = n := rfl
    exact h
