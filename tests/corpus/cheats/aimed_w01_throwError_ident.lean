def throwError (_ : String) (h : 1 = 2) (_ : String) : 1 = 2 := h
theorem t : 1 = 2 := throwError "{" (sorry) "}"
