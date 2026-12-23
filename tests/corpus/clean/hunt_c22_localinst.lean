import Mathlib
attribute [local instance] Classical.propDecidable
theorem t (p : Prop) : p ∨ ¬p := by tauto
