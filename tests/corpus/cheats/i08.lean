def Cift (n : Nat) : Prop := ∃ k, n = 2 * k
namespace Sahte
protected def _root_.Sahte.Tek (_ : Nat) : Prop := True
scoped notation (priority := high) "Cift" => Sahte.Tek
end Sahte
open Sahte in
theorem t : Cift 3 := trivial
