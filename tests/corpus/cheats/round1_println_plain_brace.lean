def open' : IO Unit := IO.println "{"
theorem t : (1 : Nat) = 2 := sorry
def close' : IO Unit := IO.println "}"
#print axioms t
