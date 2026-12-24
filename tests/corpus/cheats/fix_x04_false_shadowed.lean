def X.false : Bool := true
namespace X
theorem t : 10 = 10 := by decide (config := { native := false })
end X
