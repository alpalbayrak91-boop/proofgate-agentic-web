def q : Char := '"'
def bs : Char := '\\'
def f' (x' : Nat) := x'
theorem f'_eq (a' : Nat) : f' a' = a' := rfl
def raw := r#"he said "sorry" -/ "#
def s := s!"{f' 3} sorry {"axiom"}"
