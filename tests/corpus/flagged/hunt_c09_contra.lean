theorem not_lt_self (n : Nat) (h : n < n) : False := Nat.lt_irrefl n h
theorem false_elim' (h : False) : 1 = 2 := h.elim
theorem ne_of (a b : Nat) (h : a < b) : a ≠ b := by
  intro hab; subst hab; exact absurd h (Nat.lt_irrefl a)
