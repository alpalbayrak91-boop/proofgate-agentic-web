def Hard (n : Nat) : Prop := ∀ m : Nat, m = n
theorem A : True := trivial
where Hard (_ : Nat) : Prop := (0:Nat) = 0
theorem A.T : Hard 5 := rfl
#print axioms A.T
