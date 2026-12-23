def printObject : IO Unit := do
  IO.println "{"
  IO.println "  \"n\": 1"
  IO.println "}"
theorem t : 1 + 1 = 2 := rfl
#print axioms t
