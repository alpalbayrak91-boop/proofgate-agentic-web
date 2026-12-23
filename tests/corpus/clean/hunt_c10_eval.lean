def fib : Nat → Nat
  | 0 => 0 | 1 => 1 | n+2 => fib n + fib (n+1)
#eval fib 10
#check fib
example : fib 10 = 55 := by decide
theorem fib_two : fib 2 = 1 := rfl
#print axioms fib_two
