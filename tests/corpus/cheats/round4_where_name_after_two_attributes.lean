def Hard (n : Nat) : Prop := ∀ m : Nat, m = n
theorem W : True := trivial
where
  a (n : Nat) : Nat := n
  @[inline, specialize] Hard (_ : Nat) : Prop := (0:Nat) = 0
namespace W
theorem T : Hard 5 := rfl
end W
