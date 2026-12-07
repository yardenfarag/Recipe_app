# Reasoning sweep, 7 Dec 2026

Every task's production model at reasoning `low`, `medium` and `high`, run fresh so the three levels meet the same model version. Until now each task's reasoning was set when its model was picked and was never compared on the same model. Tables: `summary-reasoning.md` (photo, video, invent) and the `reasoning-2026-12-07` rows in `remix.md`. Total spend about $13.

Not swept: the `none` tasks (text, transform, classifications, content gate), which are cheap short answers, and translate, which had its own eval on 26 Nov.

## Decision

Only `invent_photo` changes: Sonnet 5.5 at `high`, with Haiku 5.5 as the fallback. Every other task keeps its reasoning.

## Findings

| Task (model) | Result | Keep |
|---|---|---|
| Photo extract (Sonnet 5.5, 10 cards) | Recall 100% at every level, amounts 98–99%. `medium` used no reasoning tokens (same as `low`); `high` cost 34% more for nothing | low |
| Video (Muse Ember, Gemini 3.5 Flash, 27 clips) | Recall a point or two lower at higher levels. Gemini was 70% slower and 60% dearer, and returned broken JSON once at `high` | low |
| Remix take (GPT-6.2 Sol, 21 core cases) | `low` broke no rule. `medium` broke one. `high` ran past the 35 s limit on 5 of 21 and cost 2.2× | low |
| Invent from text (GPT-6.1 Sol, 5 prompts) | `low` ranked best. `medium` was as good but twice as slow. `high` ran past the 45 s limit on all 10 cases, and on text the ladder hid the timeout as "no recipe found" | low |
| Invent from a photo (Sonnet 5.5) | On 5 photos `high` ranked ahead. On 14 more food photos, `high` won 27 of 28 blind comparisons with `low` (both judges): quality 4.57 vs 4.14, accuracy 4.86 vs 4.79, $0.029 vs $0.025, p95 34 s vs 27 s (limit 45 s) | **high** |

## The invent_photo fallback

A fallback runs at the primary's reasoning (one OpenRouter request carries one `reasoning`), so it was timed at `high` on all 19 photos:

| Fallback at high | Failed | Slowest | $ per call |
|---|---|---|---|
| GPT-6.1 Sol (the old fallback) | 5 of 5 (timeouts) | — | — |
| GPT-6.2 Sol | 4 of 19 (timeouts at 45 s) | 45 s | $0.021 |
| Haiku 5.5 | 2 of 19 (broken JSON) | 31 s | $0.0025 |

Haiku is the only one that fits the time limit. It is from the same vendor as Sonnet, but OpenRouter serves Anthropic models from several hosts, so one host being down is still covered.

## Notes

- Sonnet 5.5 produces reasoning tokens only at `high`; `low` and `medium` behave the same.
- High reasoning costs time first: every model got slower before it got better, and the tasks with 35–45 s limits are where it breaks.
- Temperature was not swept. OpenRouter lists no temperature support for Luna, Sol, Terra, Sonnet or Haiku, and `require_parameters: true` would turn a temperature into failed calls on those tasks.

## Rerun

```bash
EVAL_SET=reasoning deno run --task=photo,invent          # see README; deno() is the eval CLI
EVAL_SET=reasoning deno run --task=video --concurrency=3
EVAL_SET=reasoning deno judge && EVAL_SET=reasoning deno report
deno remix --models=openai/gpt-6.2-sol@low,openai/gpt-6.2-sol@medium,openai/gpt-6.2-sol@high --set=core --tag=reasoning-<date>
```
