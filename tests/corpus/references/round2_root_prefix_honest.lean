def Q.Hard (n : Nat) : Prop := n = n
namespace Foo
theorem T : ∀ n, _root_.Q.Hard n := sorry
end Foo
