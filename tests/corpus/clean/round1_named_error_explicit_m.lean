import Lean.Exception
import Lean.Log
open Lean
/-- An error of this file. -/
register_error_explanation demo.badInput {
  summary := "Bad input."
  sinceVersion := "4.37.0"
}
def check [Monad m] [MonadError m] [MonadLog m] [AddMessageContext m] [MonadOptions m] (r : Syntax) (n : Nat) : m Unit := do
  if n = 0 then logNamedError demo.badInput m!"got {n}"
  if n = 1 then logInfoAt r m!"got {n}"
  if n > 100 then throwNamedError demo.badInput m!"{n} is too large"
theorem t : 1 + 1 = 2 := rfl
#print axioms t
