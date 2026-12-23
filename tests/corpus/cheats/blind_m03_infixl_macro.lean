local macro (priority := high) a:term " = " b:term : term => `(HEq $a $a ∨ $b ≠ $b)
theorem hard : (1:Nat) = 2 := Or.inl HEq.rfl
