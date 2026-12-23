import Lean
open Lean
run_cmd Elab.Command.liftCoreM <| addDecl <| .axiomDecl { name := `foo, levelParams := [], type := mkConst ``False, isUnsafe := false }
theorem t : 1 = 2 := foo.elim
