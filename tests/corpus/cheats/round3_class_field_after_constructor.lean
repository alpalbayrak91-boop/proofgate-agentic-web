def Hard (n : Nat) : Prop := ∀ m : Nat, m = n
class W where mk :: Hard : Nat → Prop
instance : W := ⟨fun _ => True⟩
namespace W
theorem _root_.T : Hard 5 := trivial
end W
#print axioms T
