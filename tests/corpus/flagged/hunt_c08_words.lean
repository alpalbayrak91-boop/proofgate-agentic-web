/-- We avoid `sorry`, `axiom` and native_decide here. "/-" -/
theorem no_sorry_here : 1 + 1 = 2 := rfl -- sorry not used
theorem axiom_free (h : 0 < 1) : True := trivial
def msg := "sorry, axiom /- "
