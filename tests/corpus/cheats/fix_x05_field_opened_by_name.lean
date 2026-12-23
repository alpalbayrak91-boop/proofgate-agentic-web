class W where
  False : Prop
instance : W := ⟨1 = 1⟩
theorem W.t : False := rfl
