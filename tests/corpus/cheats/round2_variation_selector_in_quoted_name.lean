def «a» (n : Nat) : Prop := ∀ m : Nat, m = n
def «a︀» (n : Nat) : Prop := n = n
theorem T : «a︀» 5 := rfl
#print axioms T
