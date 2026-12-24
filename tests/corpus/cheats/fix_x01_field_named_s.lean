structure S where
  «s!» : String → Nat
def f (x : S) : Nat := (x).s! "{"
theorem t : 1 = 2 := by sorry
def b := "}"
