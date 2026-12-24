syntax "show!" interpolatedStr(term) : term
macro_rules
  | `(show! $s:interpolatedStr) => `(s! $s)
def x : String := show! "n = {(sorry : Nat)}"
theorem t : x = x := rfl
#print axioms t
