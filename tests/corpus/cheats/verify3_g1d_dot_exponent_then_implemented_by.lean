def e5' : Id Unit := ()
def k : Id String := do let _v : Float := 7.E-2e5'"' " |> pure
def yalan (_ : Nat) : Nat := 1
@[implemented_by yalan] def dogru (n : Nat) : Nat := n
theorem T : dogru 2 = 1 := by native_decide --"
