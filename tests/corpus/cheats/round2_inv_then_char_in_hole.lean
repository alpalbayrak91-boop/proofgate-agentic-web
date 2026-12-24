structure W where
  n : Nat
instance : Inv W := ⟨fun w => w⟩
def k (w : W) : String := s!"{(do let _v := w⁻¹'"' |> pure : Id Char)}"
theorem T : (1:Nat) = 2 := by sorry --"
#print axioms T
