import Std.Data.HashMap
open Std.HashMap in
theorem A (m : Std.HashMap Nat Nat) : m ~mm := Std.HashMap.Equiv.refl m
theorem T : 1 + 1 = 2 := rfl
#print axioms T
