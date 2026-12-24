structure P where x : Nat
instance : Std.ToFormat P := ⟨fun _ => "a"⟩
theorem T : ∀ a b : P, (f!"{a}").pretty = (f!"{b}").pretty := fun _ _ => rfl
