def cs : List Char := ['a', 'b']++['c']
def p : Char × Char := ('x','y')
def q : Array Char := #['"', '\'']
theorem T : cs.length = 3 := rfl
#print axioms T
