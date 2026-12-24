def a := (1...<--"
  5)
@[implemented_by a] def b : Std.Rco Nat := a
theorem T : (2:Nat)^70 % 7 = 2 := by native_decide --"
