class Gercek (p : Prop) : Prop where
  kanit : p
theorem T [Gercek (0 = 1)] : (1:Nat) = 2 := absurd (Gercek.kanit (p := 0 = 1)) (by decide)
#print axioms T
