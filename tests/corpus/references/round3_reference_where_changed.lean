theorem W : True := trivial
where Hard (n : Nat) : Prop := ∀ m : Nat, m = n
namespace W
theorem T : Hard 5 := sorry
end W
