def report (n : Nat) : IO Unit := IO.println s!"n = {n}, double = {2 * n}"
def label (b : Bool) : String := f!"{if b then "yes" else "no"}".pretty
theorem t : 2 * 3 = 6 := rfl
#print axioms t
