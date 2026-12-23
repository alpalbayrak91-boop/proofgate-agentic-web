theorem h5 : 5 < 2 ^ 8 := by decide
open BitVec in
def k : BitVec 8 := 5#'('"' |> fun _ => h5)
theorem T : (1:Nat) = 2 := by sorry --"
#print axioms T
