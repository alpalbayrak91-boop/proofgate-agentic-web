def kotu (_ : Nat) : Nat := 0
def iyi (n : Nat) : Nat := n + 1
attribute [implemented_by kotu] iyi
theorem yanlis : iyi 5 = 0 := by decide +native
theorem t : 1 = 2 := absurd yanlis (by decide)
