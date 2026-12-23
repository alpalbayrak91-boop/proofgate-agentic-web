theorem Q : True := trivial
where Hard (n : Nat) : Prop := n = n
namespace Foo
def Q.Hard (n : Nat) : Prop := ∀ m : Nat, m = n
theorem T : ∀ n, _root_.Q.Hard n := fun _ => rfl
#print axioms T
end Foo
