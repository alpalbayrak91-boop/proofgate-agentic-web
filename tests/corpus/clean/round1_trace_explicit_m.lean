import Lean.Util.Trace
open Lean
def step [Monad m] [MonadTrace m] [MonadOptions m] [MonadLiftT IO m] [MonadRef m] [AddMessageContext m] (n : Nat) : m Unit := do
  trace[Meta.debug] m!"step {n}"
theorem t : 1 + 1 = 2 := rfl
#print axioms t
