class V where
  Hard : Nat → Prop
class W where
  Hard : Nat → Prop
instance : V := ⟨fun n => n = 0⟩
instance : W := ⟨fun n => n = n⟩
namespace V
theorem T : ∀ n, Hard n := sorry
end V
namespace W
theorem u : Hard 0 := rfl
end W
