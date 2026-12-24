def s (n : Nat) : Nat := dbg_trace "{ "a" ++ "{" ++ toString (sorry : Nat) ++ "}" }"; n
theorem t : s 1 = s 1 := rfl
#print axioms t
