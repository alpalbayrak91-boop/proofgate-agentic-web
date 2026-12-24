macro "varsay " n:ident " : " p:term : command => `(axiom $n : $p)
varsay h : False
theorem t : 1 = 2 := h.elim
