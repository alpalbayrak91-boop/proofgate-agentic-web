def f (n : Nat) : Nat := if n = 0 then 0 else f (n + 1)
termination_by n
decreasing_by sorry
theorem t : f 0 = 0 := by unfold f; rfl
