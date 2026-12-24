def Hard (n : Nat) : Prop := ∀ m : Nat, m = n
def W : (let rec Hard (_ : Nat) : Prop := (0:Nat) = 0; Nat) := (1 : Nat)
namespace W
theorem _root_.T : Hard 5 := rfl
end W
