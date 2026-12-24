def Hard (l : List Nat) : Prop := l.length = l.length ∧ List.Nodup l
theorem T : ∀ l, Hard l := sorry
