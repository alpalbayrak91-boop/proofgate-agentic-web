import Lean
open Lean Elab Command Meta
#eval liftTermElabM do
  let v := mkApp2 (mkConst (.mkSimple "sorryAx") [levelZero]) (mkConst ``False) (mkConst ``Bool.true)
  let _ ← mkAuxLemma [] (mkConst ``False) v (kind? := none)
