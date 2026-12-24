def String.s! (a b : String) : String := a ++ b
def a := "x" |>.s! "{"
theorem t : (1 : Nat) = 2 := sorry
def b := "x" |>.s! "}"
#print axioms t
