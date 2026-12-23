theorem t (a b : Nat) (h : a < b) : a - b = 0 := Nat.sub_eq_zero_of_le (Nat.le_of_lt h)
