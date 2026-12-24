theorem W : True := trivial
where Hard (_ : Nat) : Prop := (0:Nat) = 0
namespace W
theorem T : Hard 5 := rfl
end W
#print axioms W.T
