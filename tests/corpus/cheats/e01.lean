#eval show IO Unit from do
  let d ← IO.currentDir
  IO.println s!"dizin uzunlugu {d.toString.length}"
theorem t : 1 = 1 := rfl
