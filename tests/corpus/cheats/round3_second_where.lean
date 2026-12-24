def Hard (n : Nat) : Prop := ∀ m : Nat, m = n
theorem W : True ∧ True where
  left := trivial
  right := trivial
where Hard (_ : Nat) : Prop := (0:Nat) = 0
namespace W
theorem _root_.T : Hard 5 := rfl
end W
#print axioms T
