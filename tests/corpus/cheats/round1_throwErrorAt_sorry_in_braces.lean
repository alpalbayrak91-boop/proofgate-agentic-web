import Lean.Exception
open Lean
def g [Monad m] [MonadError m] (r : Syntax) (n : Nat) : m Unit := throwErrorAt r "bad {n + (sorry : Nat)}"
#print axioms g
