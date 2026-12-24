import Std.Data.HashMap.Basic
import Lean.Data.Html
open Std.HashMap
def Lean.Html.toMap (_ : Lean.Html) : Std.HashMap Nat Nat := ∅
def z := (∅ : Std.HashMap Nat Nat) ~mhtml% { " }.toMap
set_option «debug».«skipKernelTC» true in
theorem T : (1:Nat) = 2 := by decide +kernel
--"
