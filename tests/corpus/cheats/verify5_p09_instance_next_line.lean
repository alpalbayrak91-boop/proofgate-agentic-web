import Std.Data.HashMap.Basic
import Lean.Data.Html
open Std.HashMap
def Lean.Html.toMap (_ : Lean.Html) : Std.HashMap Nat Nat := ∅
def z := (∅ : Std.HashMap Nat Nat) ~mhtml% { " }.toMap
instance
  kotu : OfNat Nat 2 := ⟨1⟩
--"
theorem T : (1:Nat) = 2 := rfl
