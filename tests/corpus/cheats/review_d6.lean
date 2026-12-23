def m! (s : String) : Nat := s.length
def a := m! "{"
theorem t : 1 = 2 := by sorry
def b := "}"
#print axioms t
