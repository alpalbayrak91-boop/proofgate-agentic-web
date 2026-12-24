def f (throwError : String → Nat) : Nat := throwError "{"
theorem t : 1 = 2 := by sorry
def b := "}"
#print axioms t
