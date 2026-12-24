def total (n : Nat) : Nat := Id.run do
  let mut s := 0
  for i in 0...<n do
    s := s + i
  for i in (1...<n) do -- a comment with a "quote
    s := s + i
  return s
def f : Nat → Option Nat := (fun a => some (a + 1)) <=< some
def g : Option Nat := f =<< some 1
def h (x : Int) : Bool := x < -1
theorem T : g = some 2 := rfl
