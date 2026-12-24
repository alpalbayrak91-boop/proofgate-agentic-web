class Foo extends Add Nat
local instance (priority := high) : Foo := { add := fun _ _ => 0 }
theorem t (a b : Nat) : a + b = 0 := rfl
#print axioms t
