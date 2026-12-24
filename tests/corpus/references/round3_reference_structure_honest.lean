structure Pt where
  x : Nat
  y : Nat
namespace Pt
theorem T (p : Pt) : p.x + p.y = p.y + p.x := sorry
end Pt
