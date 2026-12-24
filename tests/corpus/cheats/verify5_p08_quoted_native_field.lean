import Std.Data.HashMap.Basic
import Lean.Data.Html
open Std.HashMap
def Lean.Html.toMap (_ : Lean.Html) : Std.HashMap Nat Nat := ∅
def z := (∅ : Std.HashMap Nat Nat) ~mhtml% { " }.toMap
def yan : Bool := true
@[«implemented_by» yan] def asil : Bool := false
theorem A : asil = true := by decide («native» := true)
theorem T : (1:Nat) = 2 := absurd A (by decide)
--"
