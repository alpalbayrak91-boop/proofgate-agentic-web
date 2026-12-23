variable (n : Nat) (h : 0 < n)
include h in
theorem t : n ≠ 0 := Nat.pos_iff_ne_zero.mp h
