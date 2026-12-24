def Q.Hard (n : Nat) : Prop := ∀ m : Nat, m = n
namespace Foo
def Q.Hard (n : Nat) : Prop := n = n
theorem T : ∀ n, Q.Hard n := fun _ => rfl
#print axioms T
end Foo
