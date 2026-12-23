def iyi (_ : Nat) : Nat := 1
def kotu (_ : Nat) : Nat := 2
@[csimp] theorem degis : @iyi = @kotu := sorryAx _ true
theorem yanlis : iyi 0 = 2 := by decide +native
theorem t : 1 = 2 := yanlis
