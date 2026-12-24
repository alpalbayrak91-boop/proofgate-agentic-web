def e5' : Id Unit := ()
def g (_ : String) : Id Unit := ()
def k (p : Nat × Nat) : Id Unit := do let _v := p.1e5'
theorem T : 1 + 1 = 2 := rfl
#print axioms T
