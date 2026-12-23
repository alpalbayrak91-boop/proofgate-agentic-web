theorem t {G : Type} (exp log : G → G) (h : ∀ x, exp (log x) = x) (x : G) : exp (log x) = x := h x
