structure Aux where
  n : Nat
  pos : 0 < n
theorem T (n : Nat) : n + 0 = n := rfl
#print axioms T
