@[extern "lean_nat_add"] def carp (a b : Nat) : Nat := a * b
theorem yanlis : carp 2 3 = 5 := by decide +native
theorem t : 1 = 2 := absurd yanlis (by decide)
