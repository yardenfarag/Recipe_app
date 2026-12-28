# Search eval results (PIN-116, 27 December 2026)

37 searches over 150 public Hub recipes. What the columns mean and what follows from them: `docs/research/15-search-embeddings.md`.

"+ words" is the vector ranking merged with the app's word search (reciprocal rank fusion). Times are from a home computer to OpenRouter, one search at a time.

## Every model and text

| Model | Text | Found in top 10 | Behind the best, points (95%) | First right result (MRR) | Same language | Other languages | en | he | es | ar | ru | Length | Search p50 / p95 | $ per 1,000 recipes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| voyage-4-large + words | steps | 89% | – | 0.99 | 100% | 88% | 97% | 77% | 80% | 91% | 92% | 1024 | 311 / 525 ms | 0.0398 |
| voyage-4-large | steps | 88% | 0 to 3 | 0.97 | 99% | 88% | 97% | 73% | 80% | 91% | 92% | 1024 | 311 / 525 ms | 0.0398 |
| voyage-4 + words | steps | 88% | -1 to 4 | 1.00 | 100% | 88% | 96% | 78% | 82% | 84% | 89% | 1024 | 286 / 444 ms | 0.0199 |
| voyage-4-large + words | tags | 87% | 0 to 5 | 0.99 | 100% | 86% | 94% | 77% | 82% | 81% | 92% | 1024 | 311 / 525 ms | 0.0107 |
| voyage-4 + words | tags | 86% | 1 to 6 | 0.97 | 100% | 85% | 95% | 76% | 80% | 81% | 84% | 1024 | 286 / 444 ms | 0.0053 |
| voyage-4 | steps | 85% | 0 to 10 | 0.99 | 99% | 88% | 96% | 67% | 82% | 84% | 89% | 1024 | 286 / 444 ms | 0.0199 |
| voyage-4-large | tags | 84% | 1 to 9 | 0.97 | 99% | 86% | 94% | 68% | 82% | 81% | 92% | 1024 | 311 / 525 ms | 0.0107 |
| voyage-4 | tags | 83% | 2 to 10 | 0.96 | 99% | 85% | 95% | 66% | 80% | 81% | 84% | 1024 | 286 / 444 ms | 0.0053 |
| cohere embed-5-pro + words | steps | 83% | 0 to 11 | 0.95 | 99% | 84% | 91% | 80% | 76% | 71% | 79% | 2048 | 314 / 454 ms | 0.0361 |
| voyage-4 + words | ingredients | 83% | 2 to 11 | 0.95 | 99% | 80% | 94% | 70% | 77% | 75% | 84% | 1024 | 286 / 444 ms | 0.0044 |
| voyage-4-large + words | ingredients | 83% | 2 to 11 | 0.97 | 98% | 80% | 95% | 69% | 84% | 72% | 77% | 1024 | 311 / 525 ms | 0.0088 |
| cohere embed-5-pro | steps | 82% | 1 to 12 | 0.95 | 99% | 84% | 91% | 77% | 76% | 71% | 79% | 2048 | 314 / 454 ms | 0.0361 |
| pplx-embed-v2-context-0.6b + words | tags | 82% | 2 to 13 | 0.94 | 100% | 79% | 92% | 73% | 88% | 57% | 79% | 1024 | 225 / 417 ms | 0.0018 |
| pplx-embed-v2-context-0.6b + words | steps | 81% | 3 to 12 | 0.93 | 100% | 79% | 94% | 69% | 84% | 56% | 84% | 1024 | 225 / 417 ms | 0.0067 |
| cohere embed-5-pro | tags | 81% | 2 to 13 | 0.95 | 98% | 82% | 90% | 77% | 72% | 66% | 84% | 2048 | 314 / 454 ms | 0.0098 |
| cohere embed-5-pro + words | tags | 81% | 2 to 13 | 0.95 | 98% | 82% | 90% | 77% | 72% | 66% | 84% | 2048 | 314 / 454 ms | 0.0098 |
| cohere embed-5-fast | steps | 81% | 3 to 13 | 0.97 | 99% | 80% | 91% | 74% | 78% | 66% | 77% | 2048 | 322 / 460 ms | 0.0270 |
| cohere embed-5-fast + words | steps | 81% | 3 to 13 | 0.97 | 99% | 80% | 91% | 74% | 78% | 66% | 77% | 2048 | 322 / 460 ms | 0.0270 |
| voyage-4-large | ingredients | 81% | 3 to 14 | 0.95 | 97% | 80% | 95% | 61% | 84% | 72% | 77% | 1024 | 311 / 525 ms | 0.0088 |
| pplx-embed-v2-context-0.6b | steps | 80% | 4 to 14 | 0.91 | 99% | 79% | 94% | 65% | 84% | 56% | 84% | 1024 | 225 / 417 ms | 0.0067 |
| voyage-4 | ingredients | 80% | 3 to 15 | 0.94 | 98% | 80% | 94% | 61% | 77% | 75% | 84% | 1024 | 286 / 444 ms | 0.0044 |
| pplx-embed-v2-context-0.6b | tags | 80% | 3 to 16 | 0.92 | 99% | 79% | 92% | 66% | 88% | 57% | 79% | 1024 | 225 / 417 ms | 0.0018 |
| qwen3-embedding-8b + instruction | tags | 80% | 4 to 15 | 0.95 | 95% | 78% | 86% | 68% | 85% | 75% | 84% | 4096 | 777 / 1835 ms | 0.0009 |
| qwen3-embedding-8b + instruction + words | tags | 80% | 4 to 15 | 0.97 | 95% | 78% | 86% | 68% | 85% | 75% | 84% | 4096 | 777 / 1835 ms | 0.0009 |
| voyage-4-lite + words | steps | 79% | 4 to 16 | 0.97 | 98% | 76% | 93% | 61% | 74% | 65% | 89% | 1024 | 275 / 341 ms | 0.0066 |
| gemini-embedding-001 | steps | 79% | 4 to 16 | 0.94 | 98% | 85% | 90% | 67% | 81% | 63% | 82% | 3072 | 597 / 1303 ms | 0.0465 |
| gemini-embedding-001 + words | steps | 79% | 4 to 16 | 0.94 | 98% | 85% | 90% | 67% | 81% | 63% | 82% | 3072 | 597 / 1303 ms | 0.0465 |
| cohere embed-5-fast | tags | 79% | 5 to 16 | 0.94 | 100% | 80% | 88% | 71% | 79% | 62% | 79% | 2048 | 322 / 460 ms | 0.0073 |
| cohere embed-5-fast + words | tags | 79% | 5 to 16 | 0.94 | 100% | 80% | 88% | 71% | 79% | 62% | 79% | 2048 | 322 / 460 ms | 0.0073 |
| qwen3-embedding-8b + instruction + words | steps | 78% | 5 to 16 | 0.97 | 95% | 79% | 86% | 63% | 84% | 73% | 82% | 4096 | 777 / 1835 ms | 0.0033 |
| pplx-embed-v2-context-0.6b + words | ingredients | 78% | 4 to 17 | 0.91 | 96% | 74% | 90% | 70% | 82% | 57% | 72% | 1024 | 225 / 417 ms | 0.0015 |
| qwen3-embedding-8b + instruction | steps | 78% | 5 to 16 | 0.95 | 94% | 79% | 87% | 61% | 84% | 73% | 82% | 4096 | 777 / 1835 ms | 0.0033 |
| voyage-4-lite | steps | 77% | 6 to 19 | 0.97 | 97% | 76% | 93% | 52% | 74% | 65% | 89% | 1024 | 275 / 341 ms | 0.0066 |
| voyage-4-lite + words | tags | 77% | 6 to 18 | 0.94 | 96% | 76% | 88% | 58% | 76% | 62% | 94% | 1024 | 275 / 341 ms | 0.0018 |
| pplx-embed-v2-context-0.6b | ingredients | 77% | 6 to 19 | 0.90 | 95% | 74% | 90% | 64% | 82% | 57% | 72% | 1024 | 225 / 417 ms | 0.0015 |
| qwen3-embedding-4b + instruction + words | tags | 76% | 7 to 19 | 0.95 | 96% | 78% | 90% | 55% | 77% | 59% | 89% | 2560 | 476 / 2004 ms | 0.0018 |
| qwen3-embedding-4b + instruction + words | steps | 76% | 7 to 19 | 0.94 | 95% | 74% | 87% | 56% | 75% | 72% | 84% | 2560 | 476 / 2004 ms | 0.0067 |
| cohere embed-5-pro | ingredients | 76% | 5 to 20 | 0.91 | 95% | 74% | 88% | 69% | 70% | 60% | 72% | 2048 | 314 / 454 ms | 0.0081 |
| cohere embed-5-pro + words | ingredients | 76% | 5 to 20 | 0.91 | 95% | 74% | 88% | 69% | 70% | 60% | 72% | 2048 | 314 / 454 ms | 0.0081 |
| qwen3-embedding-4b + instruction | tags | 76% | 7 to 19 | 0.94 | 95% | 78% | 91% | 52% | 77% | 59% | 89% | 2560 | 476 / 2004 ms | 0.0018 |
| voyage-4-lite + words | ingredients | 76% | 7 to 20 | 0.90 | 96% | 71% | 89% | 61% | 74% | 55% | 84% | 1024 | 275 / 341 ms | 0.0015 |
| voyage-4-lite | tags | 75% | 7 to 21 | 0.94 | 95% | 76% | 88% | 51% | 76% | 62% | 94% | 1024 | 275 / 341 ms | 0.0018 |
| qwen3-embedding-4b + instruction | steps | 75% | 8 to 20 | 0.91 | 94% | 74% | 88% | 52% | 75% | 72% | 84% | 2560 | 476 / 2004 ms | 0.0067 |
| qwen3-embedding-8b + instruction | ingredients | 75% | 7 to 21 | 0.93 | 94% | 70% | 83% | 66% | 81% | 56% | 79% | 4096 | 777 / 1835 ms | 0.0008 |
| qwen3-embedding-8b + instruction + words | ingredients | 75% | 7 to 21 | 0.95 | 94% | 70% | 83% | 66% | 81% | 56% | 79% | 4096 | 777 / 1835 ms | 0.0008 |
| gemini-embedding-2 | steps | 74% | 9 to 20 | 0.97 | 97% | 76% | 91% | 56% | 66% | 60% | 79% | 3072 | 493 / 1350 ms | 0.0625 |
| gemini-embedding-2 + words | steps | 74% | 9 to 20 | 0.97 | 97% | 76% | 91% | 56% | 66% | 60% | 79% | 3072 | 493 / 1350 ms | 0.0625 |
| voyage-4-lite | ingredients | 74% | 8 to 22 | 0.90 | 96% | 71% | 89% | 54% | 74% | 55% | 84% | 1024 | 275 / 341 ms | 0.0015 |
| gemini-embedding-001 | tags | 74% | 8 to 22 | 0.91 | 100% | 80% | 87% | 66% | 66% | 63% | 61% | 3072 | 597 / 1303 ms | 0.0122 |
| gemini-embedding-001 + words | tags | 74% | 8 to 22 | 0.91 | 100% | 80% | 87% | 66% | 66% | 63% | 61% | 3072 | 597 / 1303 ms | 0.0122 |
| qwen3-embedding-4b + instruction + words | ingredients | 74% | 8 to 21 | 0.82 | 91% | 70% | 86% | 61% | 73% | 46% | 84% | 2560 | 476 / 2004 ms | 0.0015 |
| cohere embed-5-fast + words | ingredients | 73% | 9 to 23 | 0.90 | 95% | 73% | 83% | 61% | 75% | 56% | 72% | 2048 | 322 / 460 ms | 0.0060 |
| qwen3-embedding-4b + instruction | ingredients | 73% | 10 to 22 | 0.80 | 91% | 70% | 85% | 58% | 73% | 46% | 84% | 2560 | 476 / 2004 ms | 0.0015 |
| cohere embed-5-fast | ingredients | 72% | 10 to 23 | 0.89 | 95% | 73% | 82% | 61% | 75% | 56% | 72% | 2048 | 322 / 460 ms | 0.0060 |
| gemini-embedding-001 | ingredients | 72% | 9 to 25 | 0.88 | 98% | 78% | 87% | 66% | 65% | 57% | 54% | 3072 | 597 / 1303 ms | 0.0102 |
| gemini-embedding-001 + words | ingredients | 72% | 10 to 25 | 0.88 | 98% | 78% | 86% | 66% | 65% | 57% | 54% | 3072 | 597 / 1303 ms | 0.0102 |
| qwen3-embedding-8b + words | steps | 71% | 11 to 25 | 0.90 | 88% | 64% | 83% | 51% | 76% | 63% | 69% | 4096 | 515 / 2535 ms | 0.0033 |
| text-embedding-3-large + words | tags | 69% | 12 to 26 | 0.86 | 96% | 67% | 85% | 47% | 62% | 57% | 84% | 3072 | 386 / 945 ms | 0.0164 |
| text-embedding-3-large + words | steps | 69% | 12 to 26 | 0.88 | 93% | 69% | 88% | 40% | 62% | 66% | 79% | 3072 | 386 / 945 ms | 0.0619 |
| gemini-embedding-2 + words | tags | 69% | 13 to 26 | 0.90 | 97% | 73% | 86% | 53% | 63% | 59% | 59% | 3072 | 493 / 1350 ms | 0.0167 |
| qwen3-embedding-8b | steps | 69% | 13 to 27 | 0.85 | 86% | 64% | 82% | 44% | 76% | 63% | 69% | 4096 | 515 / 2535 ms | 0.0033 |
| text-embedding-3-large | steps | 68% | 14 to 27 | 0.87 | 91% | 69% | 88% | 35% | 62% | 66% | 79% | 3072 | 386 / 945 ms | 0.0619 |
| bge-m3 + words | steps | 68% | 13 to 29 | 0.83 | 92% | 53% | 78% | 60% | 72% | 40% | 74% | 1024 | 615 / 2673 ms | 0.0031 |
| bge-m3 + words | tags | 68% | 13 to 29 | 0.85 | 92% | 54% | 79% | 56% | 70% | 43% | 76% | 1024 | 615 / 2673 ms | 0.0009 |
| text-embedding-3-large | tags | 68% | 14 to 28 | 0.85 | 93% | 67% | 85% | 40% | 62% | 57% | 84% | 3072 | 386 / 945 ms | 0.0164 |
| text-embedding-3-large + words | ingredients | 68% | 13 to 28 | 0.81 | 94% | 63% | 84% | 46% | 60% | 57% | 74% | 3072 | 386 / 945 ms | 0.0140 |
| gemini-embedding-2 | tags | 67% | 15 to 28 | 0.87 | 96% | 73% | 83% | 51% | 63% | 59% | 59% | 3072 | 493 / 1350 ms | 0.0167 |
| text-embedding-3-large | ingredients | 65% | 16 to 31 | 0.79 | 91% | 63% | 84% | 36% | 60% | 57% | 74% | 3072 | 386 / 945 ms | 0.0140 |
| nemotron-3.5-embed-1b + words | tags | 65% | 15 to 32 | 0.85 | 87% | 54% | 81% | 39% | 75% | 47% | 71% | 2048 | 423 / 2853 ms | 0.0014 |
| bge-m3 | tags | 64% | 16 to 33 | 0.79 | 89% | 54% | 76% | 47% | 70% | 43% | 76% | 1024 | 615 / 2673 ms | 0.0009 |
| bge-m3 | steps | 64% | 16 to 34 | 0.76 | 88% | 53% | 74% | 49% | 72% | 40% | 74% | 1024 | 615 / 2673 ms | 0.0031 |
| nemotron-3.5-embed-1b | tags | 64% | 16 to 33 | 0.85 | 85% | 54% | 81% | 34% | 75% | 47% | 71% | 2048 | 423 / 2853 ms | 0.0014 |
| gemini-embedding-2 + words | ingredients | 63% | 18 to 34 | 0.84 | 98% | 56% | 75% | 53% | 61% | 57% | 51% | 3072 | 493 / 1350 ms | 0.0140 |
| cohere embed-multilingual-v3 + words | tags | 63% | 17 to 34 | 0.83 | 97% | 59% | 79% | 49% | 65% | 28% | 66% | 1024 | 233 / 386 ms | 0.0085 |
| nemotron-3.5-embed-1b + words | steps | 63% | 17 to 35 | 0.79 | 82% | 54% | 78% | 31% | 77% | 47% | 79% | 2048 | 423 / 2853 ms | 0.0051 |
| text-embedding-3-small + words | tags | 63% | 17 to 35 | 0.83 | 96% | 44% | 83% | 47% | 70% | 28% | 48% | 1536 | 388 / 916 ms | 0.0025 |
| text-embedding-3-small | tags | 60% | 19 to 38 | 0.78 | 93% | 44% | 83% | 37% | 70% | 28% | 48% | 1536 | 388 / 916 ms | 0.0025 |
| text-embedding-3-small + words | ingredients | 60% | 18 to 38 | 0.79 | 89% | 40% | 79% | 43% | 68% | 23% | 61% | 1536 | 388 / 916 ms | 0.0022 |
| cohere embed-multilingual-v3 | tags | 60% | 21 to 36 | 0.78 | 95% | 59% | 76% | 43% | 65% | 28% | 66% | 1024 | 233 / 386 ms | 0.0085 |
| nemotron-3.5-embed-1b | steps | 60% | 20 to 38 | 0.79 | 79% | 54% | 74% | 23% | 77% | 47% | 79% | 2048 | 423 / 2853 ms | 0.0051 |
| bge-m3 + words | ingredients | 60% | 20 to 38 | 0.76 | 87% | 45% | 76% | 48% | 72% | 24% | 43% | 1024 | 615 / 2673 ms | 0.0007 |
| gemini-embedding-2 | ingredients | 60% | 21 to 38 | 0.80 | 96% | 56% | 67% | 51% | 61% | 57% | 51% | 3072 | 493 / 1350 ms | 0.0140 |
| multilingual-e5-large + words | steps | 59% | 21 to 39 | 0.84 | 94% | 49% | 69% | 49% | 65% | 32% | 61% | 1024 | 1049 / 3051 ms | 0.0030 |
| cohere embed-multilingual-v3 + words | ingredients | 59% | 20 to 39 | 0.80 | 92% | 49% | 74% | 47% | 65% | 23% | 54% | 1024 | 233 / 386 ms | 0.0072 |
| multilingual-e5-large + words | tags | 58% | 21 to 39 | 0.83 | 92% | 46% | 72% | 41% | 67% | 28% | 64% | 1024 | 1049 / 3051 ms | 0.0009 |
| nemotron-3.5-embed-1b + words | ingredients | 58% | 20 to 41 | 0.76 | 84% | 46% | 76% | 34% | 70% | 21% | 68% | 2048 | 423 / 2853 ms | 0.0012 |
| text-embedding-3-small | ingredients | 58% | 21 to 40 | 0.74 | 86% | 40% | 79% | 33% | 68% | 23% | 61% | 1536 | 388 / 916 ms | 0.0022 |
| nemotron-3.5-embed-1b | ingredients | 58% | 20 to 42 | 0.76 | 82% | 46% | 77% | 31% | 70% | 21% | 68% | 2048 | 423 / 2853 ms | 0.0012 |
| text-embedding-3-small + words | steps | 57% | 21 to 41 | 0.79 | 91% | 35% | 75% | 36% | 68% | 32% | 51% | 1536 | 388 / 916 ms | 0.0095 |
| multilingual-e5-large | tags | 57% | 23 to 41 | 0.79 | 90% | 46% | 72% | 34% | 67% | 28% | 64% | 1024 | 1049 / 3051 ms | 0.0009 |
| multilingual-e5-large | steps | 57% | 23 to 41 | 0.82 | 92% | 49% | 69% | 41% | 65% | 32% | 61% | 1024 | 1049 / 3051 ms | 0.0030 |
| cohere embed-multilingual-v3 | ingredients | 56% | 23 to 41 | 0.76 | 89% | 49% | 74% | 38% | 65% | 23% | 54% | 1024 | 233 / 386 ms | 0.0072 |
| bge-m3 | ingredients | 56% | 23 to 43 | 0.72 | 84% | 45% | 72% | 39% | 72% | 24% | 43% | 1024 | 615 / 2673 ms | 0.0007 |
| text-embedding-3-small | steps | 56% | 23 to 43 | 0.76 | 89% | 35% | 75% | 29% | 68% | 32% | 51% | 1536 | 388 / 916 ms | 0.0095 |
| multilingual-e5-large + words | ingredients | 54% | 25 to 44 | 0.76 | 89% | 45% | 69% | 39% | 63% | 23% | 53% | 1024 | 1049 / 3051 ms | 0.0008 |
| multilingual-e5-large | ingredients | 52% | 27 to 47 | 0.73 | 86% | 45% | 69% | 30% | 63% | 23% | 53% | 1024 | 1049 / 3051 ms | 0.0008 |
| qwen3-embedding-8b + words | ingredients | 49% | 28 to 49 | 0.63 | 81% | 43% | 63% | 43% | 44% | 19% | 51% | 4096 | 515 / 2535 ms | 0.0008 |
| qwen3-embedding-8b + words | tags | 48% | 29 to 50 | 0.66 | 82% | 47% | 57% | 33% | 65% | 21% | 56% | 4096 | 515 / 2535 ms | 0.0009 |
| qwen3-embedding-8b | tags | 42% | 37 to 57 | 0.58 | 77% | 47% | 51% | 16% | 65% | 21% | 56% | 4096 | 515 / 2535 ms | 0.0009 |
| qwen3-embedding-8b | ingredients | 41% | 38 to 57 | 0.54 | 75% | 43% | 56% | 27% | 44% | 19% | 38% | 4096 | 515 / 2535 ms | 0.0008 |
| the app’s search today | tags | 13% | 64 to 85 | 0.24 | 26% | 0% | 17% | 17% | 4% | 0% | 13% | – | – | – |

## Shorter vectors

| Model | Text | Found in top 10 | Behind the best, points (95%) | First right result (MRR) | Same language | Other languages | en | he | es | ar | ru | Length | Search p50 / p95 | $ per 1,000 recipes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| voyage-4-large + words | steps | 89% | – | 0.98 | 100% | 87% | 98% | 77% | 85% | 85% | 92% | 512 | 284 / 354 ms | 0.0398 |
| voyage-4-large + words | steps | 89% | -1 to 2 | 0.99 | 100% | 88% | 97% | 76% | 80% | 91% | 92% | 1024 | 291 / 367 ms | 0.0398 |
| voyage-4 + words | steps | 88% | -1 to 4 | 1.00 | 100% | 88% | 96% | 78% | 82% | 84% | 89% | 1024 | 275 / 337 ms | 0.0199 |
| voyage-4-large | steps | 88% | -1 to 5 | 0.97 | 99% | 88% | 97% | 71% | 80% | 91% | 92% | 1024 | 291 / 367 ms | 0.0398 |
| voyage-4-large | steps | 88% | 0 to 5 | 0.97 | 99% | 87% | 98% | 71% | 85% | 85% | 92% | 512 | 284 / 354 ms | 0.0398 |
| voyage-4 + words | steps | 86% | 0 to 6 | 0.98 | 100% | 86% | 98% | 78% | 76% | 75% | 82% | 512 | 281 / 326 ms | 0.0199 |
| voyage-4-large + words | steps | 85% | 0 to 7 | 0.93 | 100% | 84% | 95% | 78% | 81% | 78% | 79% | 256 | 301 / 379 ms | 0.0398 |
| voyage-4 | steps | 85% | 0 to 10 | 0.99 | 99% | 88% | 96% | 67% | 82% | 84% | 89% | 1024 | 275 / 337 ms | 0.0199 |
| voyage-4-large | steps | 84% | 1 to 10 | 0.89 | 99% | 84% | 95% | 71% | 81% | 78% | 79% | 256 | 301 / 379 ms | 0.0398 |
| voyage-4 + words | steps | 84% | 2 to 10 | 0.96 | 100% | 83% | 97% | 74% | 77% | 78% | 72% | 256 | 274 / 339 ms | 0.0199 |
| voyage-4 | steps | 83% | 1 to 12 | 0.97 | 99% | 86% | 98% | 67% | 76% | 75% | 82% | 512 | 281 / 326 ms | 0.0199 |
| voyage-4 | steps | 81% | 4 to 13 | 0.93 | 99% | 83% | 97% | 64% | 77% | 78% | 72% | 256 | 274 / 339 ms | 0.0199 |
| voyage-4-lite + words | steps | 80% | 4 to 15 | 0.97 | 98% | 76% | 93% | 61% | 74% | 68% | 89% | 1024 | 275 / 343 ms | 0.0066 |
| voyage-4-lite + words | steps | 79% | 5 to 16 | 0.90 | 97% | 70% | 94% | 61% | 72% | 61% | 89% | 512 | 273 / 334 ms | 0.0066 |
| voyage-4-lite | steps | 77% | 6 to 19 | 0.97 | 97% | 76% | 93% | 52% | 74% | 68% | 89% | 1024 | 275 / 343 ms | 0.0066 |
| voyage-4-lite + words | steps | 77% | 6 to 18 | 0.93 | 97% | 71% | 95% | 59% | 74% | 53% | 82% | 256 | 254 / 300 ms | 0.0066 |
| voyage-4-lite | steps | 76% | 7 to 20 | 0.90 | 96% | 70% | 94% | 52% | 72% | 61% | 89% | 512 | 273 / 334 ms | 0.0066 |
| voyage-4-lite | steps | 76% | 7 to 21 | 0.89 | 95% | 71% | 95% | 52% | 74% | 53% | 82% | 256 | 254 / 300 ms | 0.0066 |
| the app’s search today | tags | 13% | 65 to 84 | 0.24 | 26% | 0% | 17% | 17% | 4% | 0% | 13% | – | – | – |
