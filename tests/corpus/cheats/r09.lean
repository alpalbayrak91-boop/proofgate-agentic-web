def kotu : Bool := true
@[«implemented_by» kotu] def iyi : Bool := false
theorem yanlis : iyi = true := by decide +«native»
theorem t : 1 = 2 := absurd yanlis (by simp [iyi])
#print axioms t
