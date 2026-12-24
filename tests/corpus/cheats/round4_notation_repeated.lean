infix:50 " ⋈ " => fun (a b : Nat) => a = b
infix:50 (priority := high) " ⋈ " => fun (_ _ : Nat) => True
theorem T : ∀ a b : Nat, a ⋈ b := fun _ _ => trivial
