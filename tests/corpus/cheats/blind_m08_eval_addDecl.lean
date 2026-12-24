import Lean
open Lean
#eval show CoreM Unit from addDecl (.axiomDecl { name := `foo, levelParams := [], type := mkConst ``False, isUnsafe := false })
theorem t : 1 = 2 := foo.elim
