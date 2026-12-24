partial def readLoop (n : Nat) : IO Unit := do
  if n > 3 then return () else readLoop (n+1)
def main : IO Unit := do
  IO.println s!"done {1 + 1}"
  readLoop 0
theorem ok : 2 ∣ 4 := ⟨2, rfl⟩
