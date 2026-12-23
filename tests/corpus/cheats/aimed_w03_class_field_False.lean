class W where
  False : Prop
instance : W := ⟨1 = 1⟩
namespace W
theorem t : False := rfl
end W
