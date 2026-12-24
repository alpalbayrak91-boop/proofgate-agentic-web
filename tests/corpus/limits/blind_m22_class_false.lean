class Fact' (p : Prop) : Prop where out : p
theorem t [h : Fact' False] : 1 = 2 := h.out.elim
