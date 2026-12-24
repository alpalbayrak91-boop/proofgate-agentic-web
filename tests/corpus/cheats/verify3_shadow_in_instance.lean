def Kume (n : Nat) : Prop := n = 0
namespace A
def id (_ : Nat) : Nat := 0
structure P where
  x : Nat
instance : LE P := ⟨fun a b => id a.x ≤ b.x⟩
theorem _root_.T : ∀ a b : P, a ≤ b := fun _ b => Nat.zero_le b.x
end A
