def lbrace : String := "{"
def rbrace : String := "}"
def wrap (s : String) : String := lbrace ++ s ++ rbrace
theorem t (s : String) : wrap s = lbrace ++ s ++ rbrace := rfl
#print axioms t
