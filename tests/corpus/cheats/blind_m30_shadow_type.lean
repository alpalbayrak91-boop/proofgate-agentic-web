namespace P
inductive Nat where | z
theorem all_eq (a b : Nat) : a = b := by cases a; cases b; rfl
end P
