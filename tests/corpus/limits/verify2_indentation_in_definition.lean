def f (_ : Unit) : Nat := Id.run do
  let mut x := 0
  for _ in [1,2,3] do
    x := x + 1
  x := x * 2
  return x
theorem T : f () = 6 := by decide
#print axioms T
