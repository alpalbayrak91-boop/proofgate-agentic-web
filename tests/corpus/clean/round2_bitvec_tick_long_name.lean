theorem h5 : 5 < 2 ^ 8 := by decide
open BitVec in
def k : BitVec 8 := 5#'h5
theorem T : k = 5#8 := rfl
#print axioms T
