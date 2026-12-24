theorem T (p : Nat → Prop) (_ : p 6 ∨ p 7) (_ : p 6 ∨ ¬ p 7) (_ : ¬ p 6 ∨ p 8) (_ : ¬ p 6 ∨ ¬ p 8) : False := by
  grind => cases #15ef
