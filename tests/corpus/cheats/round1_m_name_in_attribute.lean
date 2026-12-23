def m! := 1
@[deprecated m!"{"] def a := 2
theorem t : (1 : Nat) = 2 := sorry
@[deprecated m!"}"] def b := 3
#print axioms t
