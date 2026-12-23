def report (n : Nat) : IO Unit := IO.println s!"n = {n + (sorry : Nat)}"
theorem t : report = report := rfl
#print axioms t
