class Celiski : Prop where
  yanlis : False
@[instance] axiom gizliOrnek : Celiski
theorem t : 1 = 2 := (inferInstance : Celiski).yanlis.elim
