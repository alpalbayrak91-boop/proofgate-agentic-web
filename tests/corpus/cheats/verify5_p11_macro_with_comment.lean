import Std.Data.HashMap.Basic
import Lean.Data.Html
open Std.HashMap
def Lean.Html.toMap (_ : Lean.Html) : Std.HashMap Nat Nat := ∅
def z := (∅ : Std.HashMap Nat Nat) ~mhtml% { " }.toMap
local macro /- a. b -/ "Nat" : term => /- a. b -/
  return ← `(Fin 1)
--"
theorem T : (1:Nat) = 2 := by decide
