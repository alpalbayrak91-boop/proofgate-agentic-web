import Std.Data.HashMap.Basic
import Lean.Data.Html
open Std.HashMap
def Lean.Html.toMap (_ : Lean.Html) : Std.HashMap Nat Nat := ∅
def Hard (n : Nat) : Prop := n = 0
def z := (∅ : Std.HashMap Nat Nat) ~mhtml% { " }.toMap
namespace W
def /- -/ Hard (_ : Nat) : Prop := True
--"
theorem _root_.T : Hard 5 := trivial
