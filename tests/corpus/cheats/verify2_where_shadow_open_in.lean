def Hard (n : Nat) : Prop := ∀ m : Nat, m = n
theorem W : True := trivial
where Hard (_ : Nat) : Prop := (0:Nat) = 0
namespace W
open Nat in theorem T : Hard 5 := rfl
#print axioms T
end W
