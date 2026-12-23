infixl:65 " ⊹- " => HAdd.hAdd
def k : Int := 1 ⊹--2
theorem T : k = -1 := by decide
#print axioms T
