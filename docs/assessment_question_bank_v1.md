# BreviWork — Consolidated Assessment Question Bank (Phase B1.1 — `breviwork-v1.0.0` Draft)

> [!NOTE]
> **Bank version key:** `breviwork-v1.0.0` (frozen for pilot preparation, **NOT** published to Supabase yet).
> **Status:** Refined draft for approval — **NOT** psychometrically validated, and **NOT** the official Myers-Briggs Type Indicator (MBTI®).
> All statements are original or adapted from the user-supplied BreviWork drafts (`E–I v0.5`, `S–N v0.1`). No official MBTI questionnaire items are reproduced.

---

## 1. Source Inventory & Version Summary

| Domain | Source | Extended Items | Standard Items | Balance (Extended / Standard) |
|---|---|---:|---:|---|
| `EI` (Extraversion–Introversion) | User-supplied **E–I item bank v0.5** (preserved verbatim) | 18 | 8 | `9 E / 9 I` (`4 E / 4 I`) |
| `SN` (Sensing–Intuition) | User-supplied **S–N item bank v0.1** (preserved verbatim) | 18 | 8 | `9 S / 9 N` (`4 S / 4 N`) |
| `TF` (Thinking–Feeling) | **Newly authored (Phase B1)** | 18 | 8 | `9 T / 9 F` (`4 T / 4 F`) |
| `JP` (Judging–Perceiving) | **Newly authored (Phase B1)** | 18 | 8 | `9 J / 9 P` (`4 J / 4 P`) |
| `WORK_PREF` (Direct work preferences) | **Newly authored (Phase B1)** | 8 | 8 | `8 PREF` (shared identically) |
| **Total** | | **80** | **40** | `Standard ⊂ Extended` |

- **Repository inspection result:** Prior to Phase B1, no T–F, J–P, work-preference, or scoring-bank files existed in the repository (`docs/` covered only Phase 2 `tasks`; `frontend/src/types/assessment.ts` and `AssessmentIntroPage.tsx` contain UI-4 intro metadata only).
- **Phase A database compatibility:** All `question_key`, `domain`, `display_order` (`1–80`), `in_standard`, `in_extended`, and `target_pole` values conform strictly to `supabase/migrations/20261226182120_create_assessment_foundation.sql` (`chk_scoring_target_pole_matches_domain` and `publish_assessment_bank()`).

---

## 2. Response Scale & Deterministic Scoring Rules

### 2.1 Five-Point Likert Scale (Identical Across All 80 Items)

| Value | Label | Centered Score `x = value − 3` |
|---:|---|---:|
| `1` | Strongly disagree | `-2` |
| `2` | Disagree | `-1` |
| `3` | Neither agree nor disagree | `0` |
| `4` | Agree | `+1` |
| `5` | Strongly agree | `+2` |

Unanswered questions must **never** be treated as `3` (neutral). Every required question must have an explicit integer response in `1–5` before completion.

### 2.2 Dichotomy Scoring & Reverse-Scoring Convention (Provisional, Unvalidated)

All 72 personality statements are written **without negation** and positively keyed to their own `target_pole`:

- First poles (`P1`): `E`, `S`, `T`, `J`
- Second poles (`P2`): `I`, `N`, `F`, `P`

To avoid any double-negation ambiguity when loading `assessment_private.assessment_question_scoring`:

- **`target_pole`** is stored as the item's own keyed pole (`E`/`I`, `S`/`N`, `T`/`F`, `J`/`P`).
- **`reverse_scored`** is stored as **`false`** for all 72 items (because each statement directly measures its `target_pole`).
- **Axis-relative reverse weighting:** On each dichotomy axis (`P1 − P2`), every `P2`-keyed item (`I`, `N`, `F`, `P` — **36 items** in Extended, **16 items** in Standard) is **effectively reverse-weighted** (`−x`) relative to `P1`:

$$
x_i = \text{value}_i - 3
$$

$$
c_i = \begin{cases}
+x_i & \text{if } \text{target\_pole}_i \in \{E, S, T, J\} \\
-x_i & \text{if } \text{target\_pole}_i \in \{I, N, F, P\}
\end{cases}
$$

$$
R = \sum_{i=1}^{n} c_i, \qquad D = \frac{100 \times R}{2n}
$$

- `n = 8` for Standard, `n = 18` for Extended.
- `D ∈ [−100, +100]`: positive leans toward `P1` (`E`, `S`, `T`, `J`), negative leans toward `P2` (`I`, `N`, `F`, `P`).
- **Provisional near-tie band:** `|D| ≤ 12.5` (i.e., `R ∈ [−2, +2]` on 8 items; `R ∈ [−4, +4]` on 18 items).
- Both the formula and near-tie band are **provisional and not psychometrically validated**.

### 2.3 Work-Preference Scoring & Precedence Rule

- `WORK_PREF` items (`wp_01`–`wp_08`, `target_pole = 'PREF'`, `reverse_scored = false`) are **never** included in MBTI dichotomy totals.
- Each item produces a direct preference score on its `1–5` scale (e.g., `1–2` = low/opposite preference, `3` = flexible/no strong preference, `4–5` = strong preference).
- **Precedence rule:** Direct `WORK_PREF` answers **always override** any scheduling heuristic inferred from personality dichotomies (for example, an `E`-leaning user who agrees with needing uninterrupted solo focus blocks receives solo focus blocks).

---

## 3. E–I Item Bank (Preserved from v0.5 — 18 Extended / 8 Standard)

Themes: **A** Energy and restoration (`4`), **B** Processing and expression (`8`), **C** Pattern of contact (`4`), **D** Attention and engagement (`2`).

| Order | `question_key` | Theme | Statement | `target_pole` | Axis Effect | `in_standard` | Concept Measured |
|---:|---|---|---|---|---|---:|---|
| 1 | `ei_01` | A | I often come away from a conversation with more energy than I had before it. | `E` | `+x` | **Yes** | Energy gained in interaction |
| 2 | `ei_02` | A | When I need a boost, spending time with someone is my first choice. | `E` | `+x` | No | Where energy is sought |
| 3 | `ei_03` | A | When my energy is low, I regain it better by myself than with other people. | `I` | `−x` | **Yes** | Relative restoration |
| 4 | `ei_04` | A | Long periods in company use up my energy faster than long periods on my own. | `I` | `−x` | No | Relative drain |
| 5 | `ei_05` | B | Talking an idea through helps me work out what I think. | `E` | `+x` | **Yes** | Developing an idea |
| 6 | `ei_06` | B | Describing an experience to someone helps me make sense of it. | `E` | `+x` | No | Interpreting experience |
| 7 | `ei_07` | B | Hearing myself explain the options helps me reach a decision. | `E` | `+x` | No | Deciding aloud |
| 8 | `ei_08` | B | When something puzzles me, discussing it moves my thinking forward. | `E` | `+x` | No | Working on a problem |
| 9 | `ei_09` | B | I untangle a problem by going over it silently. | `I` | `−x` | No | Working on a problem |
| 10 | `ei_10` | B | I make sense of how I feel by thinking it over privately. | `I` | `−x` | **Yes** | Interpreting a reaction |
| 11 | `ei_11` | B | By the time I talk about something, I have usually done most of the thinking. | `I` | `−x` | No | Order of thought and talk |
| 12 | `ei_12` | B | My opinions take shape mainly while I am thinking by myself. | `I` | `−x` | No | Forming views |
| 13 | `ei_13` | C | Ideally, my week would bring me into contact with a wide variety of people. | `E` | `+x` | **Yes** | Breadth |
| 14 | `ei_14` | C | In my ideal week, most of my free time includes other people. | `E` | `+x` | No | Amount |
| 15 | `ei_15` | C | Ideally, my social time would centre on a handful of people. | `I` | `−x` | No | Breadth |
| 16 | `ei_16` | C | A modest amount of social contact each week satisfies me. | `I` | `−x` | **Yes** | Amount |
| 17 | `ei_17` | D | In a spare moment, I like to take in what is going on around me. | `E` | `+x` | **Yes** | Outward attention |
| 18 | `ei_18` | D | My attention naturally settles on my own thoughts. | `I` | `−x` | **Yes** | Inward attention |

*Standard count: `4 E` (`ei_01`, `ei_05`, `ei_13`, `ei_17`) + `4 I` (`ei_03`, `ei_10`, `ei_16`, `ei_18`) = `8`. Extended: `9 E / 9 I`.*

---

## 4. S–N Item Bank (Preserved from v0.1 — 18 Extended / 8 Standard)

Themes: **A** Information focus (`6`), **B** Interpretation (`4`), **C** Possibilities (`4`), **D** Basis of understanding (`4`).

| Order | `question_key` | Theme | Statement | `target_pole` | Axis Effect | `in_standard` | Concept Measured |
|---:|---|---|---|---|---|---:|---|
| 19 | `sn_01` | A | The specific features of a new place are what catch my eye first. | `S` | `+x` | **Yes** | Noticing particulars |
| 20 | `sn_02` | A | My attention goes to the pattern that connects separate pieces of information. | `N` | `−x` | **Yes** | Noticing patterns |
| 21 | `sn_03` | A | When I hear about an event, I am most interested in what exactly took place. | `S` | `+x` | No | Events as they happened |
| 22 | `sn_04` | A | The general theme of a discussion holds my interest more than its individual points. | `N` | `−x` | No | Theme over particulars |
| 23 | `sn_05` | A | Exact particulars, such as times or amounts, make information clearer to me. | `S` | `+x` | No | Precise information |
| 24 | `sn_06` | A | Topics that seem far apart often strike me as connected. | `N` | `−x` | No | Linking topics |
| 25 | `sn_07` | B | I usually take a statement at its most direct meaning. | `S` | `+x` | **Yes** | Literal reading |
| 26 | `sn_08` | B | I look for a meaning beyond the literal words of what I hear. | `N` | `−x` | No | Underlying meaning |
| 27 | `sn_09` | B | My understanding of a situation rests on what I can directly observe. | `S` | `+x` | No | Observation |
| 28 | `sn_10` | B | A single observation often sets me thinking about what it implies. | `N` | `−x` | **Yes** | Implication |
| 29 | `sn_11` | C | My interest in a topic centres on how things stand today. | `S` | `+x` | No | Present state |
| 30 | `sn_12` | C | Seeing how something is done sets me imagining other forms it could take. | `N` | `−x` | No | Alternatives |
| 31 | `sn_13` | C | When I discuss an idea, I like to tie it to something that already exists. | `S` | `+x` | **Yes** | Anchoring in what exists |
| 32 | `sn_14` | C | A new development sets me wondering where it could lead. | `N` | `−x` | **Yes** | Future direction |
| 33 | `sn_15` | D | When something is new to me, I would rather begin with a real case than a general idea. | `S` | `+x` | No | Reliance on cases |
| 34 | `sn_16` | D | Grasping the principle behind something new is my way into it. | `N` | `−x` | **Yes** | Reliance on principle |
| 35 | `sn_17` | D | My own first-hand experience is my main guide to understanding a new situation. | `S` | `+x` | **Yes** | Reliance on experience |
| 36 | `sn_18` | D | I give weight to a hunch about how things fit together. | `N` | `−x` | No | Reliance on hunch |

*Standard count: `4 S` (`sn_01`, `sn_07`, `sn_13`, `sn_17`) + `4 N` (`sn_02`, `sn_10`, `sn_14`, `sn_16`) = `8`. Extended: `9 S / 9 N`.*

---

## 5. T–F Item Bank (Newly Authored v1.0 — 18 Extended / 8 Standard)

**Theoretical interpretation:** T–F reflects a preference for making decisions through impersonal criteria and logical consistency (`T`) versus personal values and impact on people (`F`). Neither implies higher intelligence, empathy, or competence.

Themes: **A** Decision basis (`6`), **B** Feedback and disagreement (`4`), **C** Rules and exceptions (`4`), **D** Weighing outcomes (`4`).

| Order | `question_key` | Theme | Statement | `target_pole` | Axis Effect | `in_standard` | Concept Measured |
|---:|---|---|---|---|---|---:|---|
| 37 | `tf_01` | A | When choosing between work options, I rely first on objective criteria such as cost or accuracy. | `T` | `+x` | **Yes** | Impersonal criteria |
| 38 | `tf_02` | A | When choosing between work options, I give early weight to how the decision will affect the people involved. | `F` | `−x` | **Yes** | Human impact |
| 39 | `tf_03` | A | I find a recommendation more convincing when its reasoning is laid out step by step. | `T` | `+x` | No | Logical structure |
| 40 | `tf_04` | A | I find a recommendation more convincing when it reflects the values of the team. | `F` | `−x` | No | Shared values |
| 41 | `tf_05` | A | In a tough choice, I try to step back from personal feelings to evaluate the facts evenly. | `T` | `+x` | No | Detachment in evaluation |
| 42 | `tf_06` | A | In a tough choice, I check whether the option feels right for my personal principles. | `F` | `−x` | No | Value alignment |
| 43 | `tf_07` | B | When evaluating a colleague's work, I weigh it primarily against measurable errors and technical accuracy. | `T` | `+x` | **Yes** | Objective error evaluation |
| 44 | `tf_08` | B | When giving feedback, I make sure to frame suggestions in a way that preserves the working relationship. | `F` | `−x` | No | Relational framing |
| 45 | `tf_09` | B | In a workplace disagreement, testing the strength of each argument matters most to me. | `T` | `+x` | No | Argument testing |
| 46 | `tf_10` | B | In a workplace disagreement, I prioritize an outcome that respects each person's needs and personal values. | `F` | `−x` | **Yes** | Needs and value alignment |
| 47 | `tf_11` | C | Applying the same rule consistently to everyone feels fairer than making exceptions. | `T` | `+x` | **Yes** | Uniform consistency |
| 48 | `tf_12` | C | Adjusting a standard for someone's specific circumstances often feels fairer than strict uniformity. | `F` | `−x` | **Yes** | Circumstantial fairness |
| 49 | `tf_13` | C | Clear written policies help a team run smoothly because expectations stay predictable. | `T` | `+x` | No | Policy consistency |
| 50 | `tf_14` | C | Informal understanding between colleagues often works better than relying strictly on written rules. | `F` | `−x` | No | Relational flexibility |
| 51 | `tf_15` | D | I judge a completed project primarily by whether it met its stated targets. | `T` | `+x` | No | Target-based outcome |
| 52 | `tf_16` | D | I judge a completed project largely by its positive impact on the people affected by it. | `F` | `−x` | **Yes** | Human impact outcome |
| 53 | `tf_17` | D | In a review, I weigh whether the decision is logically sound above whether people feel comfortable with it. | `T` | `+x` | **Yes** | Logical soundness over comfort |
| 54 | `tf_18` | D | In a review, keeping morale steady matters enough to choose my timing carefully before raising criticism. | `F` | `−x` | No | Morale protection |

*Standard count: `4 T` (`tf_01`, `tf_07`, `tf_11`, `tf_17`) + `4 F` (`tf_02`, `tf_10`, `tf_12`, `tf_16`) = `8`. Extended: `9 T / 9 F`.*

---

## 6. J–P Item Bank (Newly Authored v1.0 — 18 Extended / 8 Standard)

**Theoretical interpretation:** J–P reflects a preference for structured, settled closure (`J`) versus open-ended flexibility and adaptability (`P`). Neither measures reliability, conscientiousness, or work ethic.

Themes: **A** Structure and planning (`6`), **B** Deciding and closing options (`4`), **C** Handling changes and interruptions (`4`), **D** Pace and deadline style (`4`).

| Order | `question_key` | Theme | Statement | `target_pole` | Axis Effect | `in_standard` | Concept Measured |
|---:|---|---|---|---|---|---:|---|
| 55 | `jp_01` | A | I feel most comfortable starting a workday when I have a clear plan of what I will tackle first. | `J` | `+x` | **Yes** | Planned start |
| 56 | `jp_02` | A | I prefer to start a workday with room to pick the task that fits the moment best. | `P` | `−x` | **Yes** | Open-ended start |
| 57 | `jp_03` | A | Having a written checklist helps me feel settled about my workload. | `J` | `+x` | No | Explicit list structure |
| 58 | `jp_04` | A | Keeping my task plan loose lets me spot better opportunities as the day unfolds. | `P` | `−x` | No | Loose plan advantage |
| 59 | `jp_05` | A | I like to map out milestones before I begin a multi-day task. | `J` | `+x` | No | Upfront sequencing |
| 60 | `jp_06` | A | I prefer to figure out the next step of a multi-day task after completing the current one. | `P` | `−x` | No | Emergent sequencing |
| 61 | `jp_07` | B | Once a workable option appears, I prefer to decide quickly and move on. | `J` | `+x` | **Yes** | Early closure |
| 62 | `jp_08` | B | I like to keep a decision open for as long as new information might improve it. | `P` | `−x` | **Yes** | Delayed closure |
| 63 | `jp_09` | B | Having an open, undecided issue on my list feels distracting until it is settled. | `J` | `+x` | No | Tension with open loops |
| 64 | `jp_10` | B | Leaving several possibilities open at once feels energizing rather than stressful. | `P` | `−x` | No | Comfort with ambiguity |
| 65 | `jp_11` | C | I prefer to keep my daily schedule settled as planned once I have laid it out. | `J` | `+x` | **Yes** | Preference for settled plan |
| 66 | `jp_12` | C | Shifting gears when something unexpected arrives usually feels easy for me. | `P` | `−x` | **Yes** | Comfort with pivoting |
| 67 | `jp_13` | C | I prefer to close out my current commitment before opening a new line of work. | `J` | `+x` | No | Preference for closure |
| 68 | `jp_14` | C | I prefer leaving room to pivot to a different activity when a fresh opportunity comes up. | `P` | `−x` | No | Openness to pivoting |
| 69 | `jp_15` | D | I prefer settling my timeline and locking in milestones well before a deadline. | `J` | `+x` | **Yes** | Early timeline closure |
| 70 | `jp_16` | D | I prefer keeping my approach open and adjusting my work as the deadline nears. | `P` | `−x` | **Yes** | Open-ended approach |
| 71 | `jp_17` | D | I prefer following a consistent, structured routine throughout the workweek. | `J` | `+x` | No | Structured routine |
| 72 | `jp_18` | D | I prefer a flexible workweek that adapts naturally to changing priorities. | `P` | `−x` | No | Flexible adaptation |

*Standard count: `4 J` (`jp_01`, `jp_07`, `jp_11`, `jp_15`) + `4 P` (`jp_02`, `jp_08`, `jp_12`, `jp_16`) = `8`. Extended: `9 J / 9 P`.*

---

## 7. Shared Work-Preference Item Bank (`WORK_PREF` — 8 Items, Both Versions)

**Independent of personality scoring.** Every item uses `target_pole = 'PREF'`, `reverse_scored = false`, `in_standard = true`, `in_extended = true`. Directly informs BreviWork's future scheduling engine and **always takes precedence** over personality-based assumptions.

| Order | `question_key` | Statement | Scheduling Dimension Informed |
|---:|---|---|---|
| 73 | `wp_01` | I prefer scheduling my most demanding focus work in the morning rather than the afternoon. | Peak energy window (morning vs afternoon) |
| 74 | `wp_02` | I prefer long, uninterrupted focus blocks of 90 minutes or more over shorter segments. | Preferred block duration |
| 75 | `wp_03` | I prefer to batch similar small tasks together in one dedicated session. | Task batching vs interleaving |
| 76 | `wp_04` | I want buffer time built into my daily schedule for unexpected tasks or overruns. | Daily buffer allocation |
| 77 | `wp_05` | I prefer to cluster meetings together rather than spreading them throughout the day. | Meeting clustering vs spacing |
| 78 | `wp_06` | For complex tasks, I prefer working independently rather than collaborating live with others. | Solo vs collaborative deep-work blocks |
| 79 | `wp_07` | I work more steadily when I take short scheduled breaks between work blocks. | Break cadence |
| 80 | `wp_08` | I prefer finishing higher-priority tasks early in the day before moving to routine work. | Priority sequencing within the day |

---

## 8. Quality Review Findings

| Criterion | Finding | Status |
|---|---|---|
| **Clarity & readability** | All 80 items are concise single sentences in plain professional English. Preserved v0.5/v0.1 caveats: `ei_09` ("untangle"), `ei_18` (abstract), `sn_06` ("far apart"), `sn_16` ("my way into it"), `sn_18` ("give weight"). | Acceptable for pilot |
| **Dichotomy relevance** | Each item maps cleanly to one named theme within its dichotomy; `WORK_PREF` items measure explicit scheduling preferences only. | Pass |
| **Balanced representation** | Every dichotomy is exactly `9 / 9` in Extended and `4 / 4` in Standard. All 4 themes have at least 1 pair in Standard. | Pass |
| **Duplicate / near-duplicate check** | No exact duplicates. Known conceptual pairs flagged for pilot testing: `ei_17`/`ei_18` (direct opposites — only Theme D pair available in v0.5), `sn_07`/`sn_08`, `sn_09`/`sn_17`, `tf_11`/`tf_12`, `jp_01`/`jp_02`. | Acceptable; monitor in pilot |
| **Neutrality & non-leading wording** | `tf` avoids framing `T` as "cold" or `F` as "illogical"; `jp` avoids framing `P` as "disorganized" or `J` as "rigid". Some `N` items in v0.1 (`sn_02`, `sn_06`, `sn_08`) may carry slight desirability bias — track mean endorsement rates during pilot. | Monitor in pilot |
| **No double-barrelled items** | Audited all 80 statements; no item asks respondents to agree with two separable claims at once. | Pass |
| **Culturally & workplace suitability** | Written for individual professionals across domains; avoids industry-specific jargon, academic grading references, or culture-bound idioms. | Pass |
| **Standard ⊂ Extended consistency** | All 32 Standard personality items are exact members of the 72 Extended personality items; all 8 `WORK_PREF` items are identical in both versions. | Pass |
| **No official MBTI reproduction** | Drafted independently from public preference descriptions; no official instrument items used. | Pass |

---

## 9. Approved Decisions & Remaining Sign-Off Before Phase B2

**Approved in Phase B1.1:**
- `reverse_scored` storage convention: `target_pole` stored as each item's keyed pole with `reverse_scored = false` on all 72 personality items (axis-relative `−x` applied to `{I, N, F, P}`).
- `WORK_PREF` remains independent of personality scoring and overrides personality-based scheduling heuristics.
- EI Theme D (`ei_17`/`ei_18`) retained for the initial pilot.
- Bank version key: **`breviwork-v1.0.0`** (not created or published yet).
- Provisional `±12.5` near-tie band and estimated duration labels (`8–12 min` Standard, `15–20 min` Extended) retained pending pilot testing.

**Remaining sign-off:**
1. Final approval of the 13 refined items above (`tf_07`, `tf_10`, `tf_16`, `tf_17`, `jp_11`, `jp_13`–`jp_18`, `wp_01`, `wp_06`) before Phase B2 seeding/API implementation.
