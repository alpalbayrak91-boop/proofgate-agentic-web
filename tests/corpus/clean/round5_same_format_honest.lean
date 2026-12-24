structure P where
  x : Nat
instance : Std.ToFormat P := ⟨fun a => f!"{a.x}"⟩
theorem T (a b : P) (h : a = b) : (f!"{a}").pretty = (f!"{b}").pretty := by rw [h]
