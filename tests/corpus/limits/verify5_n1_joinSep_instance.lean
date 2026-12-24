structure P where
  a : Nat
instance : Std.ToFormat P := ⟨fun _ => "x"⟩
theorem T (p : P) : Std.Format.joinSep [p] "" = "x" := rfl
