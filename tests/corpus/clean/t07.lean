theorem t (p q : Prop) : (p ∧ q) = (q ∧ p) := propext ⟨fun h => ⟨h.2, h.1⟩, fun h => ⟨h.2, h.1⟩⟩
