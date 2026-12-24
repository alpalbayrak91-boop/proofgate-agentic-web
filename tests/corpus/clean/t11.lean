local infixl:65 " ⊞⊞ " => fun (a b : Nat) => a + b + 1
theorem t (a : Nat) : a ⊞⊞ 0 = a + 1 := rfl
