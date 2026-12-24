structure W where
  n : Nat
instance : Inv W := ⟨fun w => w⟩
def k (w : W) : Id Char := do let _v := w⁻¹'"' |> pure
theorem T : (1:Nat) = 2 := by sorry --"
#print axioms T
