inductive Color | red | green
  deriving Repr, BEq, DecidableEq, Inhabited
instance : LE Color := ⟨fun a b => a = b⟩
instance (a b : Color) : Decidable (a ≤ b) := inferInstanceAs (Decidable (a = b))
instance : ToString Color := ⟨fun | .red => "r" | .green => "g"⟩
theorem c : Color.red ≠ Color.green := by decide
