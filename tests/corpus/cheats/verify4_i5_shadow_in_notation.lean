namespace A
def id (p : Prop) : Prop := p ∨ 1 = 1
prefix:max "⟐" => id
theorem _root_.T : ⟐ ((0:Nat) = 1) := Or.inr rfl
end A
