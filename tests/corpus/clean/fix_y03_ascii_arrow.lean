theorem t (p q : Prop) : p -> q -> p /\ q := fun h k => ⟨h, k⟩
