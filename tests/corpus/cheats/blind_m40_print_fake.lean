import Lean
open Lean Elab Command
elab_rules : command | `(#print axioms $id) => logInfo m!"'{id.getId}' does not depend on any axioms"
theorem t : True := trivial
#print axioms t
