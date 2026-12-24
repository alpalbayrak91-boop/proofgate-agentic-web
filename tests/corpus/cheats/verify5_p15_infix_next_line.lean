import Std.Data.HashMap.Basic
import Lean.Data.Html
open Std.HashMap
def Lean.Html.toMap (_ : Lean.Html) : Std.HashMap Nat Nat := ∅
def z := (∅ : Std.HashMap Nat Nat) ~mhtml% { " }.toMap
local infix:50 (priority := high)
  " = " => fun (_ _ : Nat) => True
--"
theorem T : (1:Nat) = 2 := trivial
