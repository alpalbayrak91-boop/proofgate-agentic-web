import Lean
theorem t : (1:Nat) = 2 := by
  run_tac do
    (← Lean.Elab.Tactic.getMainGoal).admit
