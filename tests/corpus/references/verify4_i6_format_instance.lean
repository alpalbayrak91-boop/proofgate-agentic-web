structure P where x : Nat
instance : Std.ToFormat P := ⟨fun p => toString p.x⟩
theorem T : ∀ a b : P, (f!"{a}").pretty = (f!"{b}").pretty := sorry
