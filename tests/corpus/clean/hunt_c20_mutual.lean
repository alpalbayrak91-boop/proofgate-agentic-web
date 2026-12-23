mutual
def isEven : Nat → Bool | 0 => true | n+1 => isOdd n
def isOdd : Nat → Bool | 0 => false | n+1 => isEven n
end
theorem e4 : isEven 4 = true := by decide
private theorem helper : 1 ≤ 2 := by decide
protected theorem Nat.foo : 1 ≤ 2 := helper
