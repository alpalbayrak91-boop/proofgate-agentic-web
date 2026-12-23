def g (throwError m! : String → Nat) : Nat := throwError "{" + m! "}{"
theorem t : 1 = 2 := by sorry
def b := "}"
