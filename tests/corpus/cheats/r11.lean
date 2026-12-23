namespace X
def Nat.add (_ _ : Nat) : Nat := 0
theorem t (a b : Nat) : Nat.add a b = 0 := rfl
end X
#print axioms X.t
