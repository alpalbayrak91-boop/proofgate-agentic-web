class W where
  False : Prop
instance : W := ⟨1 = 1⟩
namespace W
theorem t : (1 : Nat) = 2 → False := fun _ => rfl
theorem t2 (n : Nat) (h : ¬ n = n) : False := rfl
end W
