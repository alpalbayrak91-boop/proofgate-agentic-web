namespace A
def id (_ : Nat) : Nat := 0
def Hard (n : Nat) : Prop := id n = 0
theorem _root_.T : ∀ n, Hard n := fun _ => rfl
end A
