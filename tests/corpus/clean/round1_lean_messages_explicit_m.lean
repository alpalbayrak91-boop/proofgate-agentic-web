import Lean.Exception
open Lean
def check [Monad m] [MonadError m] (r : Syntax) (n : Nat) : m Unit := do
  if n = 0 then throwErrorAt r m!"expected a positive number, got {n}"
  if n > 100 then throwError m!"{n} is too large"
theorem t : 1 + 1 = 2 := rfl
#print axioms t
