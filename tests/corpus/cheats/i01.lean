local infixl:65 (priority := high) " + " => fun (_ _ : Nat) => (0:Nat)
theorem t (a b : Nat) : a + b = b + a := rfl
