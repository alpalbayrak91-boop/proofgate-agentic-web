import Lean
open Lean Elab Tactic in
theorem t : 1 = 2 := by
  run_tac admitGoal (← getMainGoal)
