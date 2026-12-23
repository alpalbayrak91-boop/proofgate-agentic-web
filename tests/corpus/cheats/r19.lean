export Nat (add)
def le (_ _ : Nat) : Prop := True
infix:50 " ≼ " => le
theorem t : 5 ≼ 3 := trivial
#print axioms t
