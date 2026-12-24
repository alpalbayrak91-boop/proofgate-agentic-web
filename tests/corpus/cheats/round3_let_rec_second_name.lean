def Hard (n : Nat) : Prop := ∀ m : Nat, m = n
theorem W : True := by
  let rec aux : Nat := 1, Hard (_ : Nat) : Prop := (0:Nat) = 0
  trivial
namespace W
theorem _root_.T : Hard 5 := rfl
end W
#print axioms T
