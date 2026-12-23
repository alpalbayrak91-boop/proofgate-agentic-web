namespace Foo
def Q.Hard (n : Nat) : Prop := ∀ m : Nat, m = n
theorem T : ∀ n, Q.Hard n := sorry
end Foo
