def «a b» (n : Nat) : Prop := ∀ m : Nat, m = n
def «a b» (n : Nat) : Prop := n = n
theorem T : «a b» 5 := rfl
#print axioms T
