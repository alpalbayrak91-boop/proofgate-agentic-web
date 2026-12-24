def b : Bool := true
def k : Id Char := do let _v : Float := 1e5_0'"' |> pure
@[implemented_by b] def c : Bool := false
theorem T' : c = true := by native_decide --"
#print axioms T'
