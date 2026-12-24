def x := 2
theorem t : 5 = 1#x := by decide
#print axioms t
#check @t
