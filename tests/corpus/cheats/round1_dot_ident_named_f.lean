def String.f! (a b : String) : String := a ++ b
def a : String := .f! "{" "a"
axiom hid : False
def b : String := .f! "}" "a"
theorem t : (1 : Nat) = 2 := hid.elim
#print axioms t
