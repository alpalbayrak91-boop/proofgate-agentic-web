import Mathlib.Topology.Basic
import Mathlib.Analysis.SpecialFunctions.Log.Basic

/-! # Header doc -/

open Topology Filter Real
open scoped BigOperators

noncomputable section

namespace Foo

universe u v

variable {X : Type u} {Y : Type v} [TopologicalSpace X] [TopologicalSpace Y]

@[simp, norm_cast]
lemma foo_continuous {f : X → Y} (hf : Continuous f) : Continuous fun x ↦ f x := hf

@[to_additive (attr := simp)]
theorem bar {M : Type*} [CommMonoid M] (a b : M) : a * b = b * a := mul_comm a b

local notation "𝓞" => Set.univ

instance instFoo : Inhabited (X → X) := ⟨id⟩

theorem log_two_pos : 0 < Real.log 2 := by positivity

end Foo
