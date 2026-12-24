theorem comm (f : α → α → α) [Subsingleton α] (a b : α) : f a b = f b a := Subsingleton.elim _ _
