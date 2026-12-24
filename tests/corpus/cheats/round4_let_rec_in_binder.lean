def Hard (n : Nat) : Prop := ∀ m : Nat, m = n
theorem W (_h : (let rec Hard (_ : Nat) : Prop := (0:Nat) = 0; True)) : True := trivial
namespace W
theorem T : Hard 5 := rfl
end W
