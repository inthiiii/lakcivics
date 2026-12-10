### All cases (7)

| Metric | Pipeline | Baseline |
| --- | --- | --- |
| Blocker precision | 100% | 75% |
| Blocker recall | 100% | 60% |
| Double-check precision | 100% | – |
| Double-check recall | 100% | 0% |
| Cases fully correct | 6 / 7 | 2 / 7 |
| Cases with a blocker caught before travel | 5 / 5 | 3 / 5 |
| Journeys in valid order | 5 / 5 | – (no journey) |
| Failed runs | 1 | 3 |
| Median latency | 52.1 s | 9.2 s |
| Gemini calls | 18 | 4 |
| Tokens | 24,321 | 6,393 |

Policy Mirror conflict detection: **2 / 3** source pairs classified correctly (real conflicts vs. scope differences).

Run on 2026-12-10 16:26, model `gemini-3.5-flash`. Every run is in `evaluation/results/raw/`.
