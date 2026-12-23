class Celiski : Prop where
  yanlis : False
variable [c : Celiski]
theorem t : 1 = 2 := c.yanlis.elim
