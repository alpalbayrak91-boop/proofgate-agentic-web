def lemma := 3
def w (P : Nat → Nat → Prop) := P
theorem t : (fun _ => True) lemma := trivial
#print axioms t
