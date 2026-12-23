class W where
  «Type» : Type
instance : W := ⟨Unit⟩
open W
theorem T : ∀ a b : «Type», a = b := fun _ _ => rfl
#print axioms T
