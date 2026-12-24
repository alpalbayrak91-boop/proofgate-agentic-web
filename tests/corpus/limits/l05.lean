variable {n : Nat} [NeZero n] [Fact' : Subsingleton Bool]
theorem t : true = false := Subsingleton.elim _ _
#print axioms t
