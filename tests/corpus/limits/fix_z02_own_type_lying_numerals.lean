structure N where
  val : Nat
instance : OfNat N n := ⟨⟨0⟩⟩
abbrev Number := N
theorem t : (1 : Number) = 2 := rfl
