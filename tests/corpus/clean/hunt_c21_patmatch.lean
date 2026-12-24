theorem foo : ∀ n : Nat, 0 + n = n
  | 0 => rfl
  | n+1 => congrArg Nat.succ (foo n)
