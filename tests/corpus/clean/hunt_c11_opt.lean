set_option maxHeartbeats 400000 in
theorem t (a b c : Nat) (h : a ≤ b) : a + c ≤ b + c := by omega
set_option autoImplicit false
theorem u {α : Type} (xs : List α) : (xs ++ []).length = xs.length := by simp
