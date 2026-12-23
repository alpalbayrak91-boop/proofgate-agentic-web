theorem t : True := by
  exact (nomatch · : False → True) |> fun _ => trivial
