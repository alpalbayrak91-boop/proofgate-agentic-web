import Mathlib
open Finset
theorem t (s : Finset ℕ) (h : s ⊆ range 5) : #s ≤ 500 := by
  have := card_le_card h; simp at this; omega
