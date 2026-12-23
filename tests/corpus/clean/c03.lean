set_option maxRecDepth 10000 in
theorem t : (2:Nat)^3 = 8 := by
  show_term decide
@[inherit_doc t] theorem s : 1 = 1 := by
  simp only [] <;> rfl
#print axioms t
