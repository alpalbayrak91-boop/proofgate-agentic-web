class V where
  Hard : Nat → Prop
class W where
  Hard : Nat → Prop
instance : V := ⟨fun n => n = 0⟩
instance : W := ⟨fun n => n = n⟩
namespace V
theorem u : Hard 0 := rfl
end V
namespace W
theorem _root_.T : ∀ n, Hard n := fun _ => rfl
end W
