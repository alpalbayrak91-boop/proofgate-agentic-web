class W where
  Nat : Type
  one : Nat
instance : W := ⟨Unit, ()⟩
namespace W
theorem t (a b : Nat) : a = b := (rfl : (a : Unit) = b)
end W
