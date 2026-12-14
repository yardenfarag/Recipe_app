# Recipe check (PIN-231), 14 Dec 2026

Which model should look for mistakes in an imported recipe, and how often is it wrong about a good one? The limit agreed for launch: at most 1 good recipe in 100 gets a wrong note.

**Pick: GPT-6.1 Terra at low, falling back to Sonnet 5.5.** The final prompt, which also writes each note in the five app languages:

| | Result |
|---|---|
| Known mistakes found (30 cases, 2 runs) | 60 of 60 |
| Odd but right dishes wrongly flagged (22 cases, 2 runs) | 0 of 44 |
| Random Hub recipes (300) | 26 got a note (9%). Read by hand: 25 right, 1 arguable (bone-in chicken thighs, which the recipe offers as an option) |
| Cost and time | $0.00075 a recipe, p50 1.5 s, p95 5.3 s |

## The models compared (before the translations were added)

Tune set, one run of 15 mistakes and 11 odd dishes:

| Model | Found | Wrongly flagged |
|---|---|---|
| **GPT-6.1 Terra, low** | 14 of 15 | 0 of 11 |
| GPT-6 Luna | 14 of 15 | 0 of 11 |
| Sonnet 5.5, low | 12 of 15 | 0 of 11 |
| GPT-6.2 Sol, low | 12 of 15 | 1 of 11 |

Holdout, two runs: Terra found 30 of 30 with 0 of 22 wrong, Luna 26 of 30 with 0 of 22 wrong. On the same 150 random Hub recipes Terra flagged 17, all right by hand; Luna flagged 18, about 4 of them wrong.

## The whole Hub

Terra over all 1,064 Hub recipes flagged 80 (8%): 42 with no oven or air fryer temperature, 30 with missing steps, 5 with a missing ingredient, 3 with an unused one and 1 with an odd amount (one recipe had two). By hand, 1 was wrong and 2 were arguable. $1.70.

Some of the missing steps were Pinch's own doing: the import cut off long web pages. That is fixed in the import (PR #226), not with a note.
