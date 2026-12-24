structure P where
  x : Nat
def f (p : P) : Nat := p.x
theorem t : f ⟨1⟩ = 1 := rfl
#print axioms t
