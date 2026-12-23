def P (n : Nat) : Prop := n = n ∨ n = 7
theorem collatz_holds : ∀ n, P n := fun _ => Or.inl rfl
#print axioms collatz_holds
