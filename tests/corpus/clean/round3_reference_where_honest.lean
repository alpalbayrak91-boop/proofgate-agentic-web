theorem W : True := trivial
where Hard (n : Nat) : Prop := n = n
namespace W
theorem T : Hard 5 := rfl
end W
#print axioms W.T
