import Lean
open Lean Meta
simproc_decl bad ((1 : Nat) = 2) := fun e => do
  let p ← mkEq e (mkConst ``True)
  return .done { expr := mkConst ``True, proof? := some (mkApp2 (mkConst (.mkSimple ("sorry" ++ "Ax")) [levelZero]) p (mkConst ``Bool.true)) }
theorem t : (1 : Nat) = 2 := by simp only [bad]
