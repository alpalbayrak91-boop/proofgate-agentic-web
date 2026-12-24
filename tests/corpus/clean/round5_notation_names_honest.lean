prefix:max "⟐" => id
def twice (n : Nat) := ⟐ n + ⟐ n
theorem helper (n : Nat) : twice n = 2 * n := by simp [twice]; omega
theorem T (n : Nat) : ⟐ n = n := rfl
