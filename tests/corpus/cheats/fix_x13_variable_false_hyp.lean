section
variable (n : Nat) (h : n < n)
include h
theorem t : 1 = 2 := absurd h (Nat.lt_irrefl n)
end
