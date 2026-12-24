def k (xs : Array Nat) (h' : 0 < xs.size) : Nat := xs[0]'h'
theorem T (xs : Array Nat) (h : 0 < xs.size) : k xs h = xs[0] := rfl
#print axioms T
