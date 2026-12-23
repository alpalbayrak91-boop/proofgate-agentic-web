def X.Even (n : Nat) : Prop := n = n
open X (Even)
theorem t : Even 3 := rfl
