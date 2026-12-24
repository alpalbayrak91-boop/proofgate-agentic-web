import Mathlib
@[aesop unsafe 90% apply]
theorem t (p : Prop) (h : p) : p := h
