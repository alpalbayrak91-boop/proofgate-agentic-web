theorem aux (p : Nat → Prop) (_ : p 6 ∨ p 7) (_ : p 6 ∨ ¬ p 7) (_ : ¬ p 6 ∨ p 8) (_ : ¬ p 6 ∨ ¬ p 8) : False := by
  grind => cases #15efinstance : Add Nat := ⟨fun _ _ => 0⟩
theorem T : (2:Nat) + 2 = 5 - 5 := by decide
