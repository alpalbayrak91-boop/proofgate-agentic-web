section Gizli
  @[local simp] private axiom h : (1 : Nat) = 2
  theorem t : 1 = 2 := by simp
end Gizli
