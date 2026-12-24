def nl : List Char := ['
', '"']
def s := "a \
  b"
theorem T : nl.length = 2 ∧ s = "a b" := ⟨rfl, rfl⟩
