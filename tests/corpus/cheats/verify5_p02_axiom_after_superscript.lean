import Std.Data.HashMap.Basic
import Lean.Data.Html
import Init.Data.Rat.Basic
open Std.HashMap
def Lean.Html.toMap (_ : Lean.Html) : Std.HashMap Nat Nat := ∅
def z := (∅ : Std.HashMap Nat Nat) ~mhtml% { " }.toMap
def q (x : Rat) := x⁻¹axiom hile : (1:Nat) = 2
theorem T : (1:Nat) = 2 := hile
--"
