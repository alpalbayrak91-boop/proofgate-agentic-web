structure Pt where
  x : Int
  y : Int
  deriving DecidableEq, Repr

namespace Pt
def add (p q : Pt) : Pt := ⟨p.x + q.x, p.y + q.y⟩
instance : Add Pt := ⟨add⟩
@[simp] theorem add_x (p q : Pt) : (p + q).x = p.x + q.x := rfl
@[ext] theorem ext' {p q : Pt} (hx : p.x = q.x) (hy : p.y = q.y) : p = q := by
  cases p; cases q; simp_all
end Pt
