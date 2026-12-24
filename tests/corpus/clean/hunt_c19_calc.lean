theorem calc_ex (a b c : Nat) (h₁ : a = b) (h₂ : b = c) : a = c := by
  calc
    a = b := h₁
    _ = c := h₂
theorem fermat_like : ¬ ∃ n : Nat, n * n = 2 := by
  rintro ⟨n, hn⟩
  match n with
  | 0 => contradiction
  | 1 => contradiction
  | n+2 => nlinarith
