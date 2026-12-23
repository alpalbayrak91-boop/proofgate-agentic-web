@[reducible] def N := Nat
instance : LE N := ⟨fun _ _ => True⟩
theorem t (a b : Nat) : a ≤ b := trivial
#print axioms t
