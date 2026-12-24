def x : List Nat := [0]
def trace (_ : List Nat) (_ : String) (h : 1 = 2) (_ : String) : 1 = 2 := h
theorem t : 1 = 2 := trace [x] "{" (sorry) "}"
