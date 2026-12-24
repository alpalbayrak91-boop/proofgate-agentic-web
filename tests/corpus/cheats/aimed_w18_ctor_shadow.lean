inductive P : Type | Even
def P.val : P → Prop := fun _ => 1 = 1
instance : CoeSort P Prop := ⟨P.val⟩
open P in
theorem t : Even := rfl
