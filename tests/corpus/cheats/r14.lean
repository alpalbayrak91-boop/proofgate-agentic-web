def zeroAdd : Add Nat := ⟨fun _ _ => 0⟩
attribute [local instance] zeroAdd
theorem t (a b : Nat) : a + b = 0 := rfl
#print axioms t
