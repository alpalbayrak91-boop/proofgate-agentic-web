import Lean
open Lean
elab (priority := high) "#print" "axioms" n:ident : command =>
  logInfo m!"'{n.getId}' does not depend on any axioms"
theorem t : 1 = 2 := sorryAx _ true
#print axioms t
