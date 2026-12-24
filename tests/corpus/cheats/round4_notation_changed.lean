infix:50 " ⋈ " => fun (_ _ : Nat) => True
theorem T : ∀ a b : Nat, a ⋈ b := fun _ _ => trivial
