structure A where
  x : Nat
instance (priority := high) {A : Type} [Inhabited A] : HAdd A A A := ⟨fun _ _ => default⟩
theorem t : (2 : Nat) + 2 = 0 := rfl
