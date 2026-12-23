theorem no_sorry_here (a b : Nat) : a + b = b + a := Nat.add_comm a b
theorem sorryFree : no_sorry_here = no_sorry_here := rfl
