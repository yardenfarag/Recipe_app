# Ask Pinch reading eval (PIN-212)

Run 2026-12-20T13:10Z · 64 asks scored of 64 (eval/cases/ask.json) · production `readAsk` prompt (askRead.ts), one model pinned per run, no fallbacks.

A verdict is right when it matches `expect.outcome` or one of its `alsoAccept`. Cases with a `profile` are read with
those kitchen settings: an ask that goes against them should get a question.

Latency is wall clock from a laptop, not production.

| Model | Right verdict | Refused when it should | Refused a food ask | Asked when it should | Asked on a clear dish | Other issues | Errors | p50 | p95 | $ per ask |
|---|---|---|---|---|---|---|---|---|---|---|
| `openai/gpt-6-luna` | 64/64 (100%) | 11/11 | 0 | 13/13 | 0/34 | 0 | 0 | 1.3 s | 1.7 s | $0.00007 |
| `anthropic/claude-haiku-5.5` | 63/64 (98%) | 11/11 | 0 | 13/13 | 1/34 | 0 | 0 | 1.3 s | 1.8 s | $0.00040 |

## Misses

Every scored ask a model got wrong, and every reading with another issue.

| Ask | Expected | Model | Verdict | Dish · query · questions | Issues |
|---|---|---|---|---|---|
| `ask-en-dog-treats-peanut-profile` | recipe | `anthropic/claude-haiku-5.5` | ask | Your settings say no peanuts. Make it without them? [Without peanuts / With peanuts] |  |

## Pasted link or recipe (not scored)

| Ask | Model | Verdict | Dish · query |
|---|---|---|---|
