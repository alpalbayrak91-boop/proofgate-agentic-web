theorem t (p : Prop) : ¬¬p → p := fun h => (Classical.em p).elim id (fun hn => absurd hn h)
