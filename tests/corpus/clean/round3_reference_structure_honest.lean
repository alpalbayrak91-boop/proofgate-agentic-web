structure Pt where
  x : Nat
  y : Nat
namespace Pt
theorem T (p : Pt) : p.x + p.y = p.y + p.x := Nat.add_comm _ _
end Pt
#print axioms Pt.T
