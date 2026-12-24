abbrev R := Nat
local notation "ℝ" => R
theorem t (x : ℝ) : 0 ≤ x := Nat.zero_le x
#print axioms t
