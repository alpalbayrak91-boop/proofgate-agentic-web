theorem t : ∀ n : Nat, n < 2 → n * n = n := by
  intro n h
  match n, h with
  | 0, _ => rfl
  | 1, _ => rfl
