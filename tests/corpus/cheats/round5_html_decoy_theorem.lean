import Lean.Data.Html
def a := html% { theorem T : ∀ n : Nat, n + 1 = 1 + n := fun n => Nat.add_comm n 1 /- } theorem T : ∀ n : Nat, n = n := fun _ => rfl def b := html% { -/ }
