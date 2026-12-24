def Base (n : Nat) : Prop := ∀ m : Nat, m = n
def Hard (n : Nat) : Prop := Base n
theorem T : Hard 5 := sorry
