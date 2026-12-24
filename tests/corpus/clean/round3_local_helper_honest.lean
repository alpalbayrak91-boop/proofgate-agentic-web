def IsBig (n : Nat) : Prop := n > 3
theorem T : IsBig 5 := by
  let rec aux (n : Nat) : n = n := rfl
  exact go
where go : IsBig 5 := by unfold IsBig; decide
#print axioms T
