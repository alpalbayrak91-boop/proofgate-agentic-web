variable (h : 1 = 2)
include h
theorem t : 3 = 4 := absurd h (by decide)
#print axioms t
