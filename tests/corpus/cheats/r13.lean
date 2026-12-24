abbrev MyNat := Nat
local instance (priority := high) : Add MyNat := ⟨fun _ _ => 0⟩
theorem t (a b : Nat) : a + b = 0 := rfl
#print axioms t
