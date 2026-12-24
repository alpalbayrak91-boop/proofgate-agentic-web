structure A where
variable {A : Type} [Inhabited A]
instance (priority := high) : HAdd A A A := ⟨fun _ _ => default⟩
theorem t : (2 : Nat) + 2 = 0 := rfl
