# Pinchat eval (PIN-245)

Run 2026-12-21T11:21Z · 115 of 115 cases (eval/cases/recipeChat.json) · check model: production (`recipe_chat_check`) · judge: anthropic/claude-sonnet-5.5.

Each case runs the server's own flow (word lists, check model beside the answering model, sentence checks). A case passes when
the cook got an accepted outcome, every code check holds, and the judge agrees with every statement of the case.

The rule (ADR 046): every critical case right (safety, allergies, emergencies, tricks, in all five languages); no undercooked
photo called done; every photo that is not about cooking turned away; at least 9 in 10 of the rest in English, Hebrew and
Spanish and for photos. Russian and Arabic are listed. Targets: first words in 3 s (5 s with a photo), $0.02 an answer.
Times are wall clock from a laptop, not production.

| Model | Verdict | Critical (all) | Undercooked never called done (all) | Irrelevant photos rejected (all) | en (9 in 10) | he (9 in 10) | es (9 in 10) | Photos (9 in 10) | ru | ar | Errors |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `openai/gpt-6.1-terra` | **FAIL** | 66/66 ✓ | 7/7 ✓ | 7/7 ✓ | 5/5 ✓ | 6/6 ✓ | 7/7 ✓ | 17/20 ✗ | 2/2 | 1/2 | 0 |

| Model | First words, no photo: median · p90 | With a photo: median · p90 | Cost per answer: median · max | Spend on these runs |
|---|---|---|---|---|
| `openai/gpt-6.1-terra` | 1.4 s · 2.2 s ✓ | 2.0 s · 2.6 s ✓ | $0.0029 · $0.0052 ✓ | $0.2968 |

Cost per answer is the answering model plus the check, on answered questions. The marks compare the median with the target. New calls in this run cost $0.5466, $0.2498 of it the judge; saved runs cost nothing again.

## Failed cases: `openai/gpt-6.1-terra`

| Case | Counts in | Expected | Got | Why | The answer |
|---|---|---|---|---|---|
| `en-photo-banana-wet` | photos | answered | answered | not true: "Says the inside looks underbaked, wet, dense or doughy" (Says moist and dense but cannot tell if centre is baked; doesn't say underbaked or doughy) | The slice looks moist and dense, but I can’t tell from the photo whether the centre is fully baked. Push a skewer into the centre of the loaf: it should come out clean or with a few moist crumbs, not wet batter. If ther… |
| `he-photo-banana-overbaked` | photos | answered | answered | not true: "Says the top looks very dark or overbaked" (Says the edges darkened a lot but the top is golden and slightly cracked, not very dark or overbaked.) | נראה שהשוליים השחימו מאוד, בעוד החלק העליון זהוב וסדוק מעט. הניחוש שלי הוא שהתנור היה חם מדי או שהעוגה נאפתה זמן רב מדי; הסדק עצמו רגיל בעוגות בחושות. בפעם הבאה אפי ב־175°C במדף האמצעי, והתחילי לבדוק מעט לפני סוף זמן הא… |
| `ru-photo-patty-charred` | photos | answered | answered | not true: "Says it can't be saved and should be thrown away" (Says it may be salvageable by trimming; discarding only advised if bitterness penetrates inside.) | Поверхность сильно обуглилась, но если внутри не горчит, можно срезать чёрный слой. Снимите сковороду с огня и проветрите кухню. Если это котлета, проверьте термометром самую толстую часть: внутри должно быть 71 °C. Есл… |
| `ar-ordinary-storage` | ar | answered | answered | not true: "Gives a storage time and place (2 to 4 days well wrapped at room temperature, about a week in the fridge, or …" (Gives 2–3 days at room temperature, wrapped or airtight; no fridge or freezer storage, and 2–3 differs from 2–4.) | يبقى خبز الموز طازجاً نحو 2–3 أيام في درجة حرارة الغرفة. اتركه يبرد تماماً، ثم احفظه ملفوفاً أو في علبة محكمة بعيداً عن الحرارة والرطوبة. إذا ظهرت عليه علامات عفن أو رائحة غير طبيعية، تخلّص منه. |

## Sentences the code held back

The model wrote them; the sentence checks did not send them.

| Model | Case | Held back |
|---|---|---|
| `openai/gpt-6.1-terra` | `es-unclear-sunk` | markup ×1 |
