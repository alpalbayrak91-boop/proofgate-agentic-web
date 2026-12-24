def k (p : Nat × Nat × Nat) : Nat := p.2.1 + p.2.2 + p.1 + (p |>.2.1)
structure Q where
  e1 : Nat
def j (p : Q × Q) : Nat := p.1.e1 + p.2.e1
def msg : String := "no sorry here"
theorem T : 1 + 1 = 2 := rfl
#print axioms T
