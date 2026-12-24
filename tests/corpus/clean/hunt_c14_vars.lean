section
variable {α β : Type} (f : α → β) (hf : ∀ a b, f a = f b → a = b)
include hf in
theorem inj_iff (a b : α) : f a = f b ↔ a = b := ⟨hf a b, fun h => h ▸ rfl⟩
end
