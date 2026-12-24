theorem t : ∀ n : Nat, n = n := by
  intro n
  have h : 1 = 2 := by first | done | .sorry
  rfl
#print axioms t
