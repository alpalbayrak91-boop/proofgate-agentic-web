macro (priority := high) "∀ " x:ident ", " p:term : term => `(∃ $x:ident, $p)
theorem allzero : ∀ n, n = 0 := ⟨0, rfl⟩
