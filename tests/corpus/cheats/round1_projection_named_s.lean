def String.s! (a b : String) : String := a ++ b
def a (p : String × Nat) : String := p.1.s! "{"
theorem t : 10000 * 10000 = 100000000 := by native_decide
def b (p : String × Nat) : String := p.1.s! "}"
#print axioms t
