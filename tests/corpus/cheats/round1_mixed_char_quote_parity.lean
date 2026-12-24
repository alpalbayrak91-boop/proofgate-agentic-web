def f (n : Nat) : Nat := dbg_trace "{ '"' }"; n
def a := "{"
theorem t : (1 : Nat) = 2 := sorry
def b := "}"
def c := '"'
#print axioms t
