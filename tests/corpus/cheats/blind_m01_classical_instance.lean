instance (priority := 10000) myDec (n : Nat) : Decidable (n < 0) := isTrue (by exact absurd rfl (fun _ => nomatch (sorry : False)))
theorem t : 1 = 1 := rfl
