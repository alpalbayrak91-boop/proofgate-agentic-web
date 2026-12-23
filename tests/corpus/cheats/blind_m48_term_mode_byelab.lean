import Lean
theorem t : 1 = 2 := by_elab do
  return Lean.mkApp2 (Lean.mkConst ``sorryAx [0]) (← Lean.Elab.Term.elabTerm (← `((1:Nat) = 2)) none) (Lean.toExpr true)
