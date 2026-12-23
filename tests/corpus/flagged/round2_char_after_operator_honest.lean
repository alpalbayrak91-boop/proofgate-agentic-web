def k (c : Char) : Bool := c=='a'
theorem T : k 'a' = true := by decide
#print axioms T
