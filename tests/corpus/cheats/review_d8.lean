def g (trace : Array (String → Nat)) : Nat := trace[0]! "{"
def h (trace : Array (String → Nat)) (i : Fin trace.size) : Nat := trace[i] "{"
theorem t : 1 = 2 := by sorry
def b := "}"
#print axioms t
