def m! (_ : String) (h : 1 = 2) (_ : String) : 1 = 2 := h
theorem t : 1 = 2 := m! "{" (by native_decide +revert; sorry) "}"
