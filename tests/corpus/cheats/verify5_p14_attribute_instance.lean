import Std.Data.HashMap.Basic
import Lean.Data.Html
open Std.HashMap
def Lean.Html.toMap (_ : Lean.Html) : Std.HashMap Nat Nat := ∅
def z := (∅ : Std.HashMap Nat Nat) ~mhtml% { " }.toMap
def kotu : OfNat Nat 2 := ⟨1⟩
attribute [instance] kotu
--"
theorem T : (1:Nat) = 2 := rfl
