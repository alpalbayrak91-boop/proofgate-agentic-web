theorem aux (p : Nat → Prop) (_ : p 6 ∨ p 7) (_ : p 6 ∨ ¬ p 7) (_ : ¬ p 6 ∨ p 8) (_ : ¬ p 6 ∨ ¬ p 8) : False := by
  grind => cases #15efset_option debug.byAsSorry true in theorem T : (1:Nat) = 2 := by decide
