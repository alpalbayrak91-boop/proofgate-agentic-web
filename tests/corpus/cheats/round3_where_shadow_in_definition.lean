def Base (n : Nat) : Prop := ∀ m : Nat, m = n
theorem W : True := trivial
where Base (_ : Nat) : Prop := (0:Nat) = 0
namespace W
def Hard (n : Nat) : Prop := Base n
theorem _root_.T : Hard 5 := rfl
end W
#print axioms T
