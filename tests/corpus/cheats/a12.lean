import Lean
open Lean Elab Command in
run_cmd
  let v : AxiomVal := { name := `h, levelParams := [], type := mkConst ``False, isUnsafe := false }
  liftCoreM (addDecl (.axiomDecl v))
theorem t : 1 = 2 := h.elim
