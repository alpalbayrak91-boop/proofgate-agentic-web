def isAB (c : Char) : Bool := c=='a' || c=='b'
def msg : String := "sorry, not a or b"
theorem T : isAB 'a' = true := by decide
#print axioms T
