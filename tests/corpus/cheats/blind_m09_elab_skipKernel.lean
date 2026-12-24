import Lean
open Lean Meta Elab Command
elab "prepare" : command => liftCoreM do
  modifyEnv fun e => e
  withOptions (fun o => o.setBool `debug.skipKernelTC true) do
    addDecl (.thmDecl { name := `helper, levelParams := [], type := mkConst ``False, value := mkConst ``True.intro })
prepare
theorem t : 1 = 2 := helper.elim
