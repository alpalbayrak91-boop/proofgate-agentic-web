def topla : Nat → Nat
  | 0 => 0
  | n + 1 => (n + 1) + topla n
theorem t (n : Nat) : 2 * topla n = n * (n + 1) := by
  induction n with
  | zero => rfl
  | succ k ih =>
    simp only [topla, Nat.mul_add, ih]
    simp only [Nat.add_mul, Nat.mul_add]
    omega
