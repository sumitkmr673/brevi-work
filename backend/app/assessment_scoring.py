"""Deterministic, server-side assessment scoring for BreviWork (provisional, unvalidated).

IMPORTANT:
- NOT the official MBTI instrument and NOT psychometrically validated.
- `target_pole` determines axis-relative direction:
    +x for {E, S, T, J}, -x for {I, N, F, P}, where x = value - 3.
  `reverse_scored = false` means each positively worded item directly measures
  its own `target_pole`; it does NOT mean every item adds +x to E/S/T/J.
- `WORK_PREF` items (`target_pole = 'PREF'`) are NEVER included in personality totals.
  Direct work preferences always override personality-derived scheduling heuristics.
- Provisional near-tie band: |D| <= 12.5 where D = 100 * R / (2 * n).
  Unresolved dimensions are NOT forced into a letter.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

NEAR_TIE_THRESHOLD = 12.5
PROVISIONAL_DISCLAIMER = (
    "These results are exploratory, provisional, and not psychometrically validated. "
    "BreviWork is not the official MBTI assessment, and this is not a clinical or "
    "diagnostic tool. Direct work preferences take precedence over personality-based "
    "scheduling assumptions."
)

Pole = Literal["E", "I", "S", "N", "T", "F", "J", "P", "PREF"]
DichotomyCode = Literal["EI", "SN", "TF", "JP"]

FIRST_POLE: dict[DichotomyCode, str] = {"EI": "E", "SN": "S", "TF": "T", "JP": "J"}
SECOND_POLE: dict[DichotomyCode, str] = {"EI": "I", "SN": "N", "TF": "F", "JP": "P"}

# Authoritative server-side scoring key for breviwork-v1.0.0 (never sent in public question APIs).
# Derived strictly from docs/assessment_question_bank_v1.md (Phase B1.1 approved).
SCORING_KEY_V1: dict[str, tuple[str, Pole]] = {
    # E-I (9 E, 9 I)
    "ei_01": ("EI", "E"),
    "ei_02": ("EI", "E"),
    "ei_03": ("EI", "I"),
    "ei_04": ("EI", "I"),
    "ei_05": ("EI", "E"),
    "ei_06": ("EI", "E"),
    "ei_07": ("EI", "E"),
    "ei_08": ("EI", "E"),
    "ei_09": ("EI", "I"),
    "ei_10": ("EI", "I"),
    "ei_11": ("EI", "I"),
    "ei_12": ("EI", "I"),
    "ei_13": ("EI", "E"),
    "ei_14": ("EI", "E"),
    "ei_15": ("EI", "I"),
    "ei_16": ("EI", "I"),
    "ei_17": ("EI", "E"),
    "ei_18": ("EI", "I"),
    # S-N (9 S, 9 N)
    "sn_01": ("SN", "S"),
    "sn_02": ("SN", "N"),
    "sn_03": ("SN", "S"),
    "sn_04": ("SN", "N"),
    "sn_05": ("SN", "S"),
    "sn_06": ("SN", "N"),
    "sn_07": ("SN", "S"),
    "sn_08": ("SN", "N"),
    "sn_09": ("SN", "S"),
    "sn_10": ("SN", "N"),
    "sn_11": ("SN", "S"),
    "sn_12": ("SN", "N"),
    "sn_13": ("SN", "S"),
    "sn_14": ("SN", "N"),
    "sn_15": ("SN", "S"),
    "sn_16": ("SN", "N"),
    "sn_17": ("SN", "S"),
    "sn_18": ("SN", "N"),
    # T-F (9 T, 9 F)
    "tf_01": ("TF", "T"),
    "tf_02": ("TF", "F"),
    "tf_03": ("TF", "T"),
    "tf_04": ("TF", "F"),
    "tf_05": ("TF", "T"),
    "tf_06": ("TF", "F"),
    "tf_07": ("TF", "T"),
    "tf_08": ("TF", "F"),
    "tf_09": ("TF", "T"),
    "tf_10": ("TF", "F"),
    "tf_11": ("TF", "T"),
    "tf_12": ("TF", "F"),
    "tf_13": ("TF", "T"),
    "tf_14": ("TF", "F"),
    "tf_15": ("TF", "T"),
    "tf_16": ("TF", "F"),
    "tf_17": ("TF", "T"),
    "tf_18": ("TF", "F"),
    # J-P (9 J, 9 P)
    "jp_01": ("JP", "J"),
    "jp_02": ("JP", "P"),
    "jp_03": ("JP", "J"),
    "jp_04": ("JP", "P"),
    "jp_05": ("JP", "J"),
    "jp_06": ("JP", "P"),
    "jp_07": ("JP", "J"),
    "jp_08": ("JP", "P"),
    "jp_09": ("JP", "J"),
    "jp_10": ("JP", "P"),
    "jp_11": ("JP", "J"),
    "jp_12": ("JP", "P"),
    "jp_13": ("JP", "J"),
    "jp_14": ("JP", "P"),
    "jp_15": ("JP", "J"),
    "jp_16": ("JP", "P"),
    "jp_17": ("JP", "J"),
    "jp_18": ("JP", "P"),
    # Shared work preferences (excluded from personality scoring)
    "wp_01": ("WORK_PREF", "PREF"),
    "wp_02": ("WORK_PREF", "PREF"),
    "wp_03": ("WORK_PREF", "PREF"),
    "wp_04": ("WORK_PREF", "PREF"),
    "wp_05": ("WORK_PREF", "PREF"),
    "wp_06": ("WORK_PREF", "PREF"),
    "wp_07": ("WORK_PREF", "PREF"),
    "wp_08": ("WORK_PREF", "PREF"),
}

WORK_PREF_LABELS: dict[str, str] = {
    "wp_01": "Morning focus work over afternoon",
    "wp_02": "Long uninterrupted focus blocks (90+ min)",
    "wp_03": "Batching similar small tasks together",
    "wp_04": "Built-in daily buffer time",
    "wp_05": "Clustering meetings together",
    "wp_06": "Independent work on complex tasks",
    "wp_07": "Short scheduled breaks between blocks",
    "wp_08": "Higher-priority tasks early in the day",
}


@dataclass(frozen=True)
class ComputedDichotomy:
    domain: DichotomyCode
    first_pole: str
    second_pole: str
    raw_sum: int
    item_count: int
    normalized_score: float
    leaning: str | None
    is_near_tie: bool
    near_tie_threshold: float = NEAR_TIE_THRESHOLD


@dataclass(frozen=True)
class ComputedWorkPreference:
    question_key: str
    label: str
    value: int
    strength: Literal["low", "neutral", "high"]
    overrides_personality_heuristics: bool = True


@dataclass(frozen=True)
class ComputedAssessmentResult:
    provisional_code: str
    dichotomies: list[ComputedDichotomy]
    work_preferences: list[ComputedWorkPreference]
    has_unresolved_dimensions: bool
    near_tie_threshold: float = NEAR_TIE_THRESHOLD
    is_provisional: bool = True
    is_validated: bool = False
    disclaimer: str = PROVISIONAL_DISCLAIMER


def score_completed_responses(
    responses: list[dict],
    *,
    expected_question_keys: list[str],
    scoring_key: dict[str, tuple[str, Pole]] | None = None,
) -> ComputedAssessmentResult:
    """Compute deterministic dichotomy and work-preference scores from explicit 1-5 responses.

    Raises ValueError if any expected question is missing or has an invalid value.
    Never treats missing responses as neutral (3).
    """
    key_map = scoring_key if scoring_key is not None else SCORING_KEY_V1
    by_key: dict[str, int] = {}

    for row in responses:
        qkey = row.get("question_key")
        val = row.get("value")
        if not isinstance(qkey, str) or qkey not in key_map:
            continue
        if isinstance(val, bool) or not isinstance(val, int) or not (1 <= val <= 5):
            raise ValueError(f"Invalid response value for {qkey}")
        if qkey in by_key:
            raise ValueError(f"Duplicate response for {qkey}")
        by_key[qkey] = val

    missing = [k for k in expected_question_keys if k not in by_key]
    if missing:
        raise ValueError(f"Cannot score incomplete attempt; missing {len(missing)} responses")

    raw_sums: dict[DichotomyCode, int] = {"EI": 0, "SN": 0, "TF": 0, "JP": 0}
    counts: dict[DichotomyCode, int] = {"EI": 0, "SN": 0, "TF": 0, "JP": 0}
    work_prefs: list[ComputedWorkPreference] = []

    for qkey in expected_question_keys:
        domain, target_pole = key_map[qkey]
        value = by_key[qkey]

        if domain == "WORK_PREF":
            strength: Literal["low", "neutral", "high"]
            if value <= 2:
                strength = "low"
            elif value == 3:
                strength = "neutral"
            else:
                strength = "high"
            work_prefs.append(
                ComputedWorkPreference(
                    question_key=qkey,
                    label=WORK_PREF_LABELS.get(qkey, qkey),
                    value=value,
                    strength=strength,
                )
            )
            continue

        dich: DichotomyCode = domain  # type: ignore[assignment]
        centered = value - 3
        if target_pole == FIRST_POLE[dich]:
            contribution = centered
        elif target_pole == SECOND_POLE[dich]:
            contribution = -centered
        else:
            raise ValueError(f"Invalid target_pole '{target_pole}' for domain '{domain}'")

        raw_sums[dich] += contribution
        counts[dich] += 1

    dichotomies: list[ComputedDichotomy] = []
    code_chars: list[str] = []
    has_unresolved = False

    for dich in ("EI", "SN", "TF", "JP"):
        n = counts[dich]
        if n <= 0:
            raise ValueError(f"Missing questions for dichotomy {dich}")
        r = raw_sums[dich]
        d = round((100.0 * r) / (2.0 * n), 2)
        is_near_tie = abs(d) <= NEAR_TIE_THRESHOLD
        if is_near_tie:
            leaning = None
            code_chars.append("X")
            has_unresolved = True
        elif d > NEAR_TIE_THRESHOLD:
            leaning = FIRST_POLE[dich]
            code_chars.append(FIRST_POLE[dich])
        else:
            leaning = SECOND_POLE[dich]
            code_chars.append(SECOND_POLE[dich])

        dichotomies.append(
            ComputedDichotomy(
                domain=dich,
                first_pole=FIRST_POLE[dich],
                second_pole=SECOND_POLE[dich],
                raw_sum=r,
                item_count=n,
                normalized_score=d,
                leaning=leaning,
                is_near_tie=is_near_tie,
            )
        )

    return ComputedAssessmentResult(
        provisional_code="".join(code_chars),
        dichotomies=dichotomies,
        work_preferences=work_prefs,
        has_unresolved_dimensions=has_unresolved,
    )
