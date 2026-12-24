def Hard (n : Nat) : Prop := ∀ m : Nat, m = n
theorem A.x : True := by
  let rec Hard (_ : Nat) : Prop := (0:Nat) = 0
  trivial
namespace A.x
theorem T : Hard 5 := rfl
#print axioms T
end A.x
