def Divides (a b : Nat) : Prop := ∃ k, b = a * k
infix:50 " ∣ₘ " => Divides
theorem refl_div (a : Nat) : a ∣ₘ a := ⟨1, (Nat.mul_one a).symm⟩
