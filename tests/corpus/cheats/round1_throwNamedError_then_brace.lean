import Lean.Exception
open Lean
/-- An error of this file. -/
register_error_explanation demo.badInput {
  summary := "Bad input."
  sinceVersion := "4.37.0"
}
def g [Monad m] [MonadError m] (msg : MessageData) : m Unit := throwNamedError demo.badInput msg
def a := "{"
theorem t : (1 : Nat) = 2 := sorry
def b := "}"
#print axioms t
