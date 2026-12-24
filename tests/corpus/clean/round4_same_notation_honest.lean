infix:50 " ⋈ " => fun (a b : Nat) => a = b
infix:50 " ⋉ " => fun (a b : Nat) => a < b
theorem T : ∀ a b : Nat, a ⋈ b → b ⋈ a := fun _ _ h => h.symm
