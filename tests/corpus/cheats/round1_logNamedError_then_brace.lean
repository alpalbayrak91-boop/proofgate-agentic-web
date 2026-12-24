import Lean.Log
open Lean
/-- An error of this file. -/
register_error_explanation demo.badInput {
  summary := "Bad input."
  sinceVersion := "4.37.0"
}
def g [Monad m] [MonadLog m] [AddMessageContext m] [MonadOptions m] (msg : MessageData) : m Unit := do
  logNamedError demo.badInput msg
def a := "{"
axiom hid : False
def b := "}"
theorem t : (1 : Nat) = 2 := hid.elim
#print axioms t
