structure P where
  a : Nat
instance : Std.ToFormat P := ⟨fun p => toString p.a⟩
theorem T (p : P) : Std.Format.joinSep [p] "" = "x"
