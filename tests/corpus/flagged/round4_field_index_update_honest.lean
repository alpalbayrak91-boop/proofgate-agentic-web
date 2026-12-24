structure Q where
  foo : Nat
  e5 : Nat
def f (p : Q × Nat) : Q × Nat := { p with 1.foo := 3 }
def g (p : Q × Nat) : Q × Nat := { p with 1.e5 := 3 }
def s := "no sorry here"
theorem T : 0x10.succ = 17 := rfl
