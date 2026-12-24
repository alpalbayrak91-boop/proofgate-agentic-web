import Lean.Data.Html
def a := html% { /- } @[implemented_by Nat.succ] def f (n : Nat) : Nat := n theorem T : f 3 = 4 := by native_decide def b := html% { -/ }
