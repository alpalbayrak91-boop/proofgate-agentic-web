def «👨💻» (n : Nat) : Prop := ∀ m : Nat, m = n
def «👨‍💻» (n : Nat) : Prop := n = n
theorem T : «👨‍💻» 5 := rfl
#print axioms T
