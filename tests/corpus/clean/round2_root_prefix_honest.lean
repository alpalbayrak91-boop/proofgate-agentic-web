def Q.Hard (n : Nat) : Prop := n = n
namespace Foo
theorem T : ∀ n, _root_.Q.Hard n := fun _ => rfl
#print axioms T
end Foo
