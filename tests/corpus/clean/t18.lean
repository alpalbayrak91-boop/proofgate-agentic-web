structure Nokta where
  x : Nat
  y : Nat
instance : Add Nokta := ⟨fun a b => ⟨a.x + b.x, a.y + b.y⟩⟩
@[simp] theorem Nokta.add_x (a b : Nokta) : (a + b).x = a.x + b.x := rfl
theorem t (a b : Nokta) : (a + b).x = (b + a).x := by simp [Nat.add_comm]
