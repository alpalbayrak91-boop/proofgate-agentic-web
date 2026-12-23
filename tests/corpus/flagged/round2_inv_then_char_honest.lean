structure W where
  n : Nat
instance : Inv W := ⟨fun w => w⟩
def k (w : W) : Id Char := do let _v := w⁻¹'x' |> pure
theorem T : (k ⟨0⟩ : Char) = 'x' := rfl
#print axioms T
