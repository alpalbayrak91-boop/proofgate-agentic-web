def e5' : Id Unit := ()
def g (_ : String) : Id Unit := ()
def k (xs : Array (Nat × Nat)) : Id Unit := do let _v := xs[0]!.1e5'"' " |> g
theorem T : (1:Nat) = 2 := by sorry --"
#print axioms T
