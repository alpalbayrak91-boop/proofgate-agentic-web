def k : Bool := "a" != r"b\"
theorem T : k = true := by decide
#print axioms T
