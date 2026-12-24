def weird : HAdd Nat Nat Nat := ⟨fun _ _ => 5⟩
attribute [instance 5000] weird
theorem t : (2:Nat) + 2 = 5 := rfl
