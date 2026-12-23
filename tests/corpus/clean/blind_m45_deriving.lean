structure S where
  x : Nat
  deriving DecidableEq, Repr
theorem t (s : S) : s = s := rfl
