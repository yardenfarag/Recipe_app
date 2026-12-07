# LLM eval results

Generated 2026-12-07 by `eval/cli.ts report`. Ingredient matching by `anthropic/claude-opus-5.5`, blind ranking by `google/gemini-3.1-pro-preview` and `anthropic/claude-opus-5.5` (each case ranked by both; "avg rank" pools them). Latency is model time per call over every run, `--repeat` runs included; $/call is OpenRouter's reported cost from the first run. Candidate spend for this run: $6.1791.

## Photo extract (10 cards, 3 handwritten)

| model | n | call errors | schema ok | p50 | p95 | $/call | reasoning tokens | ingredient recall | amount accuracy | extra items/recipe | steps (1–5) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `anthropic/claude-sonnet-5.5@low` | 10 | 0 | 100% | 11.1 s | 18.3 s | $0.0215 | 0 | 100% | 98% | 0.2 | 4.8 |
| `anthropic/claude-sonnet-5.5@medium` | 10 | 0 | 100% | 7.9 s | 17.7 s | $0.0217 | 0 | 100% | 99% | 0.2 | 4.7 |
| `anthropic/claude-sonnet-5.5@high` | 10 | 0 | 100% | 14.0 s | 27.6 s | $0.0289 | 688 | 100% | 99% | 0.1 | 4.9 |

## Video extract, video only, no caption (27 posts, 16 Hebrew)

| model | n | call errors | schema ok | p50 | p95 | $/call | reasoning tokens | ingredient recall | amount accuracy | extra items/recipe | steps (1–5) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `meta/muse-ember@low` | 27 | 0 | 100% | 9.8 s | 12.9 s | $0.0016 | 641 | 68% | 11% | 0.6 | 2.8 |
| `meta/muse-ember@medium` | 27 | 0 | 100% | 11.6 s | 14.5 s | $0.0018 | 962 | 66% | 12% | 0.7 | 2.7 |
| `meta/muse-ember@high` | 27 | 0 | 100% | 11.6 s | 14.8 s | $0.0020 | 1602 | 65% | 11% | 0.6 | 2.7 |
| `google/gemini-3.5-flash@low` | 27 | 0 | 100% | 11.8 s | 19.8 s | $0.0259 | 656 | 67% | 14% | 0.5 | 2.7 |
| `google/gemini-3.5-flash@medium` | 27 | 0 | 100% | 19.2 s | 26.1 s | $0.0407 | 2311 | 67% | 12% | 0.6 | 2.7 |
| `google/gemini-3.5-flash@high` | 27 | 1 | 96% | 20.1 s | 26.5 s | $0.0433 | 2781 | 65% | 11% | 0.5 | 2.8 |

## Video extract, Hebrew posts only

| model | n | call errors | schema ok | p50 | p95 | $/call | reasoning tokens | ingredient recall | amount accuracy | extra items/recipe | steps (1–5) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `meta/muse-ember@low` | 16 | 0 | 100% | 10.2 s | 13.0 s | $0.0017 | 699 | 75% | 15% | 0.7 | 2.9 |
| `meta/muse-ember@medium` | 16 | 0 | 100% | 12.0 s | 14.5 s | $0.0019 | 1090 | 73% | 16% | 0.9 | 2.8 |
| `meta/muse-ember@high` | 16 | 0 | 100% | 12.3 s | 14.8 s | $0.0022 | 1730 | 73% | 16% | 0.9 | 2.9 |
| `google/gemini-3.5-flash@low` | 16 | 0 | 100% | 11.9 s | 21.1 s | $0.0282 | 772 | 76% | 19% | 0.5 | 2.8 |
| `google/gemini-3.5-flash@medium` | 16 | 0 | 100% | 19.5 s | 28.6 s | $0.0455 | 2731 | 76% | 16% | 0.7 | 2.8 |
| `google/gemini-3.5-flash@high` | 16 | 1 | 94% | 20.1 s | 26.5 s | $0.0462 | 3015 | 73% | 15% | 0.6 | 2.8 |

## Invent (5 photos, 5 text)

| model | n | call errors | schema ok | p50 | p95 | $/call | reasoning tokens | accuracy (1–5) | quality (1–5) | avg rank | rank by gemini 3.1 | rank by claude opus | ranked #1 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `anthropic/claude-sonnet-5.5@low` | 10 | 0 | 100% | 11.4 s | 15.8 s | $0.0253 | 0 | 4.16 | 3.89 | 4.26 | 4.20 | 4.33 | 0% |
| `anthropic/claude-sonnet-5.5@medium` | 10 | 0 | 100% | 15.7 s | 19.9 s | $0.0263 | 0 | 4.26 | 4.11 | 3.53 | 3.50 | 3.56 | 10% |
| `anthropic/claude-sonnet-5.5@high` | 10 | 0 | 100% | 18.5 s | 31.6 s | $0.0338 | 561 | 4.26 | 4.47 | 2.58 | 2.50 | 2.67 | 25% |
| `openai/gpt-6.1-sol@low` | 10 | 0 | 100% | 17.7 s | 31.6 s | $0.0144 | 0 | 4.15 | 4.60 | 2.37 | 2.40 | 2.33 | 15% |
| `openai/gpt-6.1-sol@medium` | 10 | 0 | 100% | 33.9 s | 42.4 s | $0.0236 | 458 | 4.32 | 4.58 | 2.53 | 2.90 | 2.11 | 40% |
| `openai/gpt-6.1-sol@high` | 10 | 5 | 50% | 45.0 s | 45.0 s | $0.00000 | 0 | 1.44 | 1.00 | 5.44 | 5.00 | 6.00 | 5% |
| `openai/gpt-6.2-sol@high` | 10 | 1 | 90% | 44.4 s | 45.1 s | $0.0123 | 319 | — | — | — | — | — | 0% |
| `anthropic/claude-haiku-5.5@high` | 10 | 0 | 100% | 23.4 s | 30.5 s | $0.0026 | 2498 | — | — | — | — | — | 0% |

## Invent, photos only

| model | n | call errors | schema ok | p50 | p95 | $/call | reasoning tokens | accuracy (1–5) | quality (1–5) | avg rank | rank by gemini 3.1 | rank by claude opus | ranked #1 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `anthropic/claude-sonnet-5.5@low` | 5 | 0 | 100% | 14.2 s | 15.8 s | $0.0272 | 0 | 3.90 | 4.10 | 3.60 | 3.40 | 3.80 | 0% |
| `anthropic/claude-sonnet-5.5@medium` | 5 | 0 | 100% | 17.1 s | 19.9 s | $0.0280 | 0 | 4.10 | 4.00 | 3.10 | 2.80 | 3.40 | 20% |
| `anthropic/claude-sonnet-5.5@high` | 5 | 0 | 100% | 18.5 s | 31.6 s | $0.0338 | 443 | 4.10 | 4.30 | 2.70 | 3.00 | 2.40 | 30% |
| `openai/gpt-6.1-sol@low` | 5 | 0 | 100% | 21.7 s | 31.6 s | $0.0151 | 0 | 3.90 | 4.40 | 2.80 | 2.80 | 2.80 | 0% |
| `openai/gpt-6.1-sol@medium` | 5 | 0 | 100% | 39.8 s | 42.4 s | $0.0260 | 471 | 4.20 | 4.40 | 2.80 | 3.00 | 2.60 | 50% |
| `openai/gpt-6.1-sol@high` | 5 | 5 | 0% | — | — | — | — | — | — | — | — | — | 0% |
| `openai/gpt-6.2-sol@high` | 5 | 1 | 80% | 34.5 s | 44.4 s | $0.0232 | 566 | — | — | — | — | — | 0% |
| `anthropic/claude-haiku-5.5@high` | 5 | 0 | 100% | 23.4 s | 24.4 s | $0.0025 | 2272 | — | — | — | — | — | 0% |

## Invent, text only

| model | n | call errors | schema ok | p50 | p95 | $/call | reasoning tokens | accuracy (1–5) | quality (1–5) | avg rank | rank by gemini 3.1 | rank by claude opus | ranked #1 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `anthropic/claude-sonnet-5.5@low` | 5 | 0 | 100% | 11.1 s | 13.0 s | $0.0234 | 0 | 4.44 | 3.67 | 5.00 | 5.00 | 5.00 | 0% |
| `anthropic/claude-sonnet-5.5@medium` | 5 | 0 | 100% | 15.6 s | 16.5 s | $0.0247 | 0 | 4.44 | 4.22 | 4.00 | 4.20 | 3.75 | 0% |
| `anthropic/claude-sonnet-5.5@high` | 5 | 0 | 100% | 21.3 s | 25.4 s | $0.0338 | 678 | 4.44 | 4.67 | 2.44 | 2.00 | 3.00 | 20% |
| `openai/gpt-6.1-sol@low` | 5 | 0 | 100% | 15.1 s | 21.0 s | $0.0136 | 0 | 4.40 | 4.80 | 1.89 | 2.00 | 1.75 | 30% |
| `openai/gpt-6.1-sol@medium` | 5 | 0 | 100% | 33.9 s | 38.5 s | $0.0213 | 446 | 4.44 | 4.78 | 2.22 | 2.80 | 1.50 | 30% |
| `openai/gpt-6.1-sol@high` | 5 | 0 | 100% | 45.0 s | 45.0 s | $0.00000 | 0 | 1.44 | 1.00 | 5.44 | 5.00 | 6.00 | 10% |
| `openai/gpt-6.2-sol@high` | 5 | 0 | 100% | 45.0 s | 45.1 s | $0.0035 | 121 | — | — | — | — | — | 0% |
| `anthropic/claude-haiku-5.5@high` | 5 | 0 | 100% | 23.4 s | 30.5 s | $0.0026 | 2725 | — | — | — | — | — | 0% |

## Invent, 14 more food photos (reasoning set only)

| model | n | call errors | schema ok | p50 | p95 | $/call | reasoning tokens | accuracy (1–5) | quality (1–5) | avg rank | rank by gemini 3.1 | rank by claude opus | ranked #1 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `anthropic/claude-sonnet-5.5@low` | 14 | 0 | 100% | 11.9 s | 26.9 s | $0.0254 | 0 | 4.79 | 4.14 | 1.96 | 1.93 | 2.00 | 4% |
| `anthropic/claude-sonnet-5.5@medium` | 0 | 0 | — | — | — | — | — | — | — | — | — | — | 0% |
| `anthropic/claude-sonnet-5.5@high` | 14 | 0 | 100% | 13.7 s | 33.5 s | $0.0292 | 158 | 4.86 | 4.57 | 1.04 | 1.07 | 1.00 | 96% |
| `openai/gpt-6.1-sol@low` | 0 | 0 | — | — | — | — | — | — | — | — | — | — | 0% |
| `openai/gpt-6.1-sol@medium` | 0 | 0 | — | — | — | — | — | — | — | — | — | — | 0% |
| `openai/gpt-6.1-sol@high` | 0 | 0 | — | — | — | — | — | — | — | — | — | — | 0% |
| `openai/gpt-6.2-sol@high` | 14 | 3 | 79% | 38.1 s | 43.2 s | $0.0204 | 487 | — | — | — | — | — | 0% |
| `anthropic/claude-haiku-5.5@high` | 14 | 2 | 86% | 17.8 s | 31.1 s | $0.0024 | 2333 | — | — | — | — | — | 0% |
