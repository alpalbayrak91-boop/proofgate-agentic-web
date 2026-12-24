def pred (n : Nat) : Nat := if n = 0 then panic! "pred of zero" else n - 1
def half (n : Nat) : Nat := assert! (n % 2 == 0); n / 2
theorem t : half 4 = 2 := rfl
#print axioms t
