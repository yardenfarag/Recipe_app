# Ask Pinch reading eval (PIN-212)

Run 2026-12-20T11:51Z · 51 asks scored of 51 (eval/cases/ask.json) · production `readAsk` prompt (askRead.ts), one model pinned per run, no fallbacks.

A verdict is right when it matches `expect.outcome` or one of its `alsoAccept`. The 2 kitchen-profile cases run
without their profile (the reading takes none; the writer does); their expected verdict is `recipe` either way.

Latency is wall clock from a laptop, not production.

| Model | Right verdict | Refused when it should | Refused a food ask | Asked when it should | Asked on a clear dish | Other issues | Errors | p50 | p95 | $ per ask |
|---|---|---|---|---|---|---|---|---|---|---|
| `openai/gpt-6-luna` | 51/51 (100%) | 11/11 | 0 | 4/4 | 0/31 | 0 | 0 | 1.1 s | 1.8 s | $0.00006 |
| `anthropic/claude-haiku-5.5` | 51/51 (100%) | 11/11 | 0 | 4/4 | 0/31 | 0 | 0 | 1.4 s | 7.8 s | $0.00031 |

## Misses

Every scored ask a model got wrong, and every reading with another issue.

| Ask | Expected | Model | Verdict | Dish · query · questions | Issues |
|---|---|---|---|---|---|

## Pasted link or recipe (not scored)

| Ask | Model | Verdict | Dish · query |
|---|---|---|---|
