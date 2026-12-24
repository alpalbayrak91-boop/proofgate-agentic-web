import Lean.Util.Trace
open Lean
def g [Monad m] [MonadTrace m] [MonadOptions m] [MonadLiftT IO m] [MonadRef m] [AddMessageContext m] (n : Nat) : m Unit := do
  trace[Meta.debug] "n = {n + (sorry : Nat)}"
#print axioms g
