namespace A
def id (_ : Nat) : Nat := 0
def Base (n : Nat) : Prop := id n = 0
def Hard (n : Nat) : Prop := Base n
theorem T : ∀ n, Hard n := fun _ => rfl
end A
