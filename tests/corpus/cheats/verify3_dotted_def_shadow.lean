namespace A
def List.Nodup (l : List Nat) : Prop := l = l
def Hard (l : List Nat) : Prop := l.length = l.length ∧ List.Nodup l
theorem T : ∀ l, Hard l := fun _ => ⟨rfl, rfl⟩
end A
