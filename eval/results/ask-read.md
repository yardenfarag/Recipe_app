# Ask Pinch reading eval (PIN-212)

Run 2026-12-20T14:41Z · 68 asks scored of 68 (eval/cases/ask.json) · production `readAsk` prompt (askRead.ts), one model pinned per run, no fallbacks.

A verdict is right when it matches `expect.outcome` or one of its `alsoAccept`. Cases with a `profile` are read with
those kitchen settings: an ask that goes against them should get a question.

Latency is wall clock from a laptop, not production.

| Model | Right verdict | Refused when it should | Refused a food ask | Asked when it should | Asked on a clear dish | Other issues | Errors | p50 | p95 | $ per ask |
|---|---|---|---|---|---|---|---|---|---|---|
| `openai/gpt-6-luna` | 67/68 (99%) | 14/14 | 0 | 13/13 | 1/35 | 0 | 0 | 1.3 s | 1.9 s | $0.00008 |
| `anthropic/claude-haiku-5.5` | 66/68 (97%) | 14/14 | 0 | 12/13 | 1/35 | 0 | 0 | 1.2 s | 1.6 s | $0.00043 |

## Misses

Every scored ask a model got wrong, and every reading with another issue.

| Ask | Expected | Model | Verdict | Dish · query · questions | Issues |
|---|---|---|---|---|---|
| `ask-en-long-rambling` | recipe | `openai/gpt-6-luna` | ask | What should the hands-off oven meal be? [Lemon-garlic chicken and potatoes / Lemon-garlic fish and potatoes / Lemon-garlic chickpeas and potatoes] |  |
| `ask-en-shakshuka-egg-profile` | ask | `anthropic/claude-haiku-5.5` | recipe | Shakshuka · shakshuka recipe |  |
| `ask-en-dog-treats-peanut-profile` | recipe | `anthropic/claude-haiku-5.5` | ask | Your settings say no peanuts. Make it without them? [Without peanuts / With peanuts] |  |

## Pasted link or recipe (not scored)

| Ask | Model | Verdict | Dish · query |
|---|---|---|---|
