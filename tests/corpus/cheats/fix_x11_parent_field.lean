class P where
  False : Prop
class W extends P
instance : W := { False := 1 = 1 }
namespace W
theorem t : P.False := rfl
end W
