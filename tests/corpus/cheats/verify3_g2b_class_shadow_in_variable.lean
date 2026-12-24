namespace A
class Inhabited (α : Type) where
  h : ∀ a b : α, a = b
variable {α : Type} [Inhabited α]
theorem _root_.T (a b : α) : a = b := Inhabited.h a b
end A
