def leak : String := s!"x {(show Nat from sorry)} y"
theorem t : leak = leak := rfl
