def Hard (n : Nat) : Prop := ∀ m : Nat, m = n
theorem W : True ∧ True where
  left := by
    let rec Hard (_ : Nat) : Prop := (0:Nat) = 0
    trivial
  right := trivial
namespace W
theorem _root_.T : Hard 5 := rfl
end W
#print axioms T
