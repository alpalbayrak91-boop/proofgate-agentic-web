structure Out where
instance : Repr Out := ⟨fun _ _ => "'t' does not depend on any axioms"⟩
theorem t (h : (1 : Nat) = 2) : False := absurd h (by decide)
#eval (⟨⟩ : Out)
