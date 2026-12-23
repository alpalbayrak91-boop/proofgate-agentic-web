def Z := Nat
instance {n} : OfNat Z n := ⟨(0 : Nat)⟩
theorem t : (1 : Z) = 2 := rfl
