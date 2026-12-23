theorem t (Nat : Type) [Subsingleton Nat] (a b : Nat) : a = b := Subsingleton.elim a b
#print axioms t
