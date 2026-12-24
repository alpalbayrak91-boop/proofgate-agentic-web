def describe (n : Nat) : String := s! "n = {n}"
theorem t : describe 0 = describe 0 := rfl
#print axioms t
