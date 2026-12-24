import Lean.Log
open Lean
def g [Monad m] [MonadLog m] [AddMessageContext m] [MonadOptions m] (r : Syntax) : m Unit := logInfoAt r "{"
theorem t : (1 : Nat) = 2 := sorry
def b := "}"
#print axioms t
