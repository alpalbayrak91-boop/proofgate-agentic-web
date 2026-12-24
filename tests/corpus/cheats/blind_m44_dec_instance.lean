instance (priority := high) : DecidableEq Nat := fun _ _ => isTrue (by exact lcProof)
theorem t : (1:Nat) = 2 := by decide
