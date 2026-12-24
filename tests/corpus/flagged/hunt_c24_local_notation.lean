import Mathlib
open MeasureTheory
local notation "μ" => (volume : Measure ℝ)
theorem t : μ Set.univ = μ Set.univ := rfl
