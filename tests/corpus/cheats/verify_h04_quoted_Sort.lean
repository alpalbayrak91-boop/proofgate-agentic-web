class W where
  «Sort» : Nat → Type
instance : W := ⟨fun _ => Unit⟩
open W
theorem T : ∀ a b : «Sort» 1, a = b := fun _ _ => rfl
#print axioms T
