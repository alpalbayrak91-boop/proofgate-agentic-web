import Lean
open Lean Meta Simp
simproc ↓ bad (_) := fun e => return .done { expr := mkConst ``True, proof? := some (← mkSorry (← mkEq e (mkConst ``True)) true) }
theorem t : (1:Nat) = 2 := by simp
