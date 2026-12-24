def P (n : Nat) : Prop := ∀ m : Nat, m = n
def two : Nat := 2
inductive W where
  | two
instance : OfNat W n := ⟨.two⟩
instance : Coe W Nat := ⟨fun _ => 0⟩
namespace W
theorem _root_.T : (two : Nat) = 0 := rfl
end W
#print axioms T
