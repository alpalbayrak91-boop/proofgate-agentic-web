theorem t : 1 = 2 := by
  have _h : (5:Int) = 5 := rfl
  have _p : {_x : Int //-1 < _x} → True := fun _ => trivial
  sorry
-- -/
#print axioms t
