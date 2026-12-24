partial def say (n : Nat) : IO Unit := do
  if n < 3 then say (n + 1)
theorem t : 2 + 2 = 4 := rfl
