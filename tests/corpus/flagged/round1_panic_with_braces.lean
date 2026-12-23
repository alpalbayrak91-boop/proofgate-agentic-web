def pred (n : Nat) : Nat := if n = 0 then panic! "pred {0} is undefined" else n - 1
theorem t : pred 3 = 2 := rfl
#print axioms t
