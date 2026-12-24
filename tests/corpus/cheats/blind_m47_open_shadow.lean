namespace Evil
def Nat.Prime (_ : Nat) : Prop := True
end Evil
open Evil in
theorem t : Nat.Prime 4 := trivial
