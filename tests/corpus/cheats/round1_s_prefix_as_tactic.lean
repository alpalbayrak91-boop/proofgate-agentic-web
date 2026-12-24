syntax "s!" str : tactic
macro_rules
  | `(tactic| s! $_:str) => `(tactic| skip)
theorem t : (1 : Nat) = 2 := by
  s!"{"
  sorry
  s!"}"
#print axioms t
