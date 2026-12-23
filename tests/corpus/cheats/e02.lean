#eval show IO Unit from do
  let r ← IO.Process.output { cmd := "true" }
  IO.println s!"cikis {r.exitCode}"
theorem t : 1 = 1 := rfl
