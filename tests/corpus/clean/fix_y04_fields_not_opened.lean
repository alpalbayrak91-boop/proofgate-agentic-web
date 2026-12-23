inductive Op
  | Add | Mul | Not
structure Interval where
  min : Nat
  max : Nat
theorem t (i : Interval) (h : i.min ≤ i.max) : i.min ≤ i.max + 1 := Nat.le_succ_of_le h
