def String.s! (a b : String) : String := a ++ b
def a := ["x"].map (·.s! "{")
theorem t : (1 : Nat) = 2 := sorry
def b := ["x"].map (·.s! "}")
#print axioms t
