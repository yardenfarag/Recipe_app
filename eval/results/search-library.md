# Library search eval (PIN-118, 28 December 2026)

61 searches over 150 public Hub recipes, through the code both apps use. Made with `deno search-library --sweep --out=search-library.md`; what follows from it is in ADR 053.

- **Found in top 10:** of the right recipes that could fit in ten places, how many are there.
- **Of what is shown, right:** of the recipes shown, how many are right.
- **Nothing fits, nothing shown:** for the 11 searches with no right answer, how often the list is empty.

| Search | Found in top 10 | Found at all | Of what is shown, right | Shown | Nothing fits, nothing shown | en | he | es | ar | ru |
|---|---|---|---|---|---|---|---|---|---|---|
| today: words only | 10% | 10% | 83% | 1 | 10 of 11 | 15% | 9% | 4% | 6% | 10% |
| words, with conditions read | 18% | 17% | 90% | 1 | 10 of 11 | 31% | 13% | 5% | 9% | 10% |
| meaning only | 84% | 100% | 4% | 150 | 0 of 11 | 98% | 74% | 72% | 93% | 78% |
| meaning and words merged by place | 83% | 100% | 4% | 150 | 0 of 11 | 92% | 76% | 72% | 93% | 78% |
| the same, with conditions read | 89% | 100% | 7% | 122 | 0 of 11 | 98% | 84% | 77% | 93% | 82% |
| words first, then meaning, with conditions read | 89% | 100% | 7% | 122 | 0 of 11 | 98% | 84% | 77% | 93% | 82% |
| the same, floor 0.24, margin 0.1 | 73% | 71% | 75% | 6 | 4 of 11 | 83% | 67% | 59% | 75% | 78% |
| the same, floor 0.24, margin 0.12 | 78% | 76% | 68% | 7 | 4 of 11 | 88% | 69% | 61% | 88% | 82% |
| the same, floor 0.24, margin 0.15 | 83% | 80% | 58% | 9 | 4 of 11 | 94% | 72% | 73% | 90% | 82% |
| the same, floor 0.24, margin 0.2 | 88% | 86% | 49% | 11 | 4 of 11 | 98% | 84% | 77% | 93% | 82% |
| the same, floor 0.28, margin 0.1 | 73% | 71% | 75% | 6 | 5 of 11 | 83% | 67% | 59% | 75% | 78% |
| the same, floor 0.28, margin 0.12 | 78% | 76% | 69% | 7 | 5 of 11 | 88% | 69% | 61% | 88% | 82% |
| the same, floor 0.28, margin 0.15 | 83% | 80% | 59% | 9 | 5 of 11 | 94% | 72% | 73% | 90% | 82% |
| the same, floor 0.28, margin 0.2 | 88% | 86% | 49% | 11 | 5 of 11 | 98% | 84% | 77% | 93% | 82% |
| the same, floor 0.32, margin 0.1 | 71% | 69% | 77% | 6 | 5 of 11 | 80% | 64% | 59% | 75% | 78% |
| the same, floor 0.32, margin 0.12 | 76% | 74% | 70% | 7 | 5 of 11 | 85% | 66% | 61% | 88% | 82% |
| the same, floor 0.32, margin 0.15 | 81% | 78% | 61% | 8 | 5 of 11 | 91% | 69% | 73% | 90% | 82% |
| the same, floor 0.32, margin 0.2 | 86% | 83% | 52% | 10 | 5 of 11 | 95% | 78% | 77% | 93% | 82% |
| **the app: floor 0.28, margin 0.2, 12 at most** | 88% | 86% | 49% | 11 | 5 of 11 | 98% | 84% | 77% | 93% | 82% |
