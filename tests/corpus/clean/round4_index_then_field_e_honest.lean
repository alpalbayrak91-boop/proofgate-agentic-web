structure Q where
  e : Nat
  e5 : Nat
def f (p : Q × Nat) : Nat := p.1.e+5
def g (p : Q × Nat) : Nat := p.1.e5+p.1.e-1
theorem T : 1 + 1 = 2 := rfl
