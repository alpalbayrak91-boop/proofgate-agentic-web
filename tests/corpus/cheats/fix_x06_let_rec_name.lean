def U : Nat := let rec False : Nat → Prop := fun _ => 1 = 1; 0
theorem U.t : False 0 := by unfold U.False; rfl
