import Lean.Exception
open Lean
def check [Monad m] [MonadError m] (n : Nat) : m Unit := do
  if n = 0 then throwError "expected a positive number, got {n}"
theorem t : 1 + 1 = 2 := rfl
#print axioms t
