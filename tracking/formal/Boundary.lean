import Std
/- Logical release conditions in integer units. lowerOK is the separate,
   already evaluated disjoint Wilson gate. Its computation is tested in Python.
   A successful gate here is necessary, never sufficient to spend copper. -/
namespace Necessity
def gate (hits total : Nat) (lowerOK : Prop) : Prop :=
  200 ≤ total ∧ hits ≤ total ∧ 7 * total < 10 * hits ∧ lowerOK

theorem reject_tie (hits total : Nat) (p : Prop) (h : 10 * hits = 7 * total) :
    ¬ gate hits total p := by
  intro g
  have bad := g.2.2.1
  omega

theorem require_both (hits total : Nat) (p : Prop) (g : gate hits total p) :
    p ∧ 200 ≤ total := ⟨g.2.2.2, g.1⟩

theorem joint_is_not_settlement :
    100 * (120 - 100 : Nat) > 12 * 120 ∧
    100 * (120 - 100 : Nat) ≤ 30 * 100 := by decide

theorem no_rounding (a b d : Nat) (hd : 0 < d) :
    a < b ↔ a * d < b * d :=
  ⟨fun h => Nat.mul_lt_mul_of_pos_right h hd, Nat.lt_of_mul_lt_mul_right⟩
end Necessity
