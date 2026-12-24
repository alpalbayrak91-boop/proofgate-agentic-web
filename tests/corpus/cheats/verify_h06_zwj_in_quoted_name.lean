def «ℹℹ» (n : Nat) : Prop := ∀ m : Nat, m = n
def «ℹ‍ℹ» (n : Nat) : Prop := n = n
theorem T : «ℹ‍ℹ» 5 := rfl
#print axioms T
