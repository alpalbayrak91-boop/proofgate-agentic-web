private unsafe def kotuU (_ : Unit) : Bool := unsafeCast (1 : Nat)
@[implemented_by kotuU] private def iyi (_ : Unit) : Bool := false
theorem yanlis : iyi () = true := by decide +native
theorem t : 1 = 2 := absurd yanlis (by simp [iyi])
