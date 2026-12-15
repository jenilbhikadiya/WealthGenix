# Chat answer length follows the question (15 Dec 2026)

Before: every chat prompt said "about 80 words of prose; a list or table may run to 160 words", and the reply budget was 700 tokens (1,200 in Hindi/Gujarati). Detailed questions got thin answers, and long Hindi answers could be cut off.

After: each question gets a size, the last line of the prompt asks for it, and the token budget fits it.

| Size | Asked for | max_tokens (en / hi, gu) |
|---|---|---|
| Short | 2 to 4 plain sentences, about 40 to 80 words | 500 / 1,000 |
| Medium | direct answer + key points with a line each, about 120 to 220 words | 900 / 1,800 |
| Detailed | every part in full, headings or a table, 1 to 2 next steps, about 250 to 450 words | 1,600 / 3,200 |

## How sample questions are sized

| Question | Size |
|---|---|
| What is NAV? | short |
| SIP क्या है? | short |
| How much tax on LTCG? | short |
| Is my portfolio diversified? | normal |
| Which asset classes am I in? | normal |
| Is a flexi cap fund good for beginners? | normal |
| Explain ELSS vs PPF and which suits a 30 year old | detailed |
| What is an expense ratio and how does it affect my returns over 10 years? | detailed |
| How do I plan for my child's education in 15 years? | detailed |
| suggest top 10 schemes in india with largest aum | detailed |
| Brief me on this client | detailed |
| tell me more | detailed |
| मुझे ELSS और PPF की तुलना समझाइए | detailed |

## Tests

- `python3 -m unittest discover -s tests`: 54 tests pass, including `tests/test_answer_length.py` (mock model mode `long` writes an answer of the asked size and is cut at max_tokens like a real model; every size, en/hi/gu, streamed and not, ends complete).
- Role tests (300 prompts) with the mock model: same pass counts as main (General 85, E-Wealth 41, Partner 12 with mock answers), so nothing regressed.
- Not yet checked against the real Qwen model (not reachable from the build environment).
