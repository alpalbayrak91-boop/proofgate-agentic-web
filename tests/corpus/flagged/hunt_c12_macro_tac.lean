syntax "triv" : tactic
macro_rules
  | `(tactic| triv) => `(tactic| first | rfl | trivial | omega)
theorem t (a : Nat) : a + 0 = a := by triv
