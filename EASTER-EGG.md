# Easter egg — what building this cost

Not hidden, just a bit of fun: the numbers behind this take-home exercise. One Copilot
session, 21 December 2026, DeepSeek V4.1 Flash on the author's own API key.

Everything here was measured from the session's own event log, and every price is the
vendor's published rate card fetched the same day. Numbers are **as at 19:48 UTC**
(the session kept going after this file was written, so they drift a little).

## Time — 58 minutes of work

The session ran **18:09:24 → 19:48 UTC (1 h 38 m 33 s)**. Subtract the gaps between prompts
— the time spent reading an answer and typing the next one — and the work was:

| # | Prompt (UTC) | Worked | Idle until the next prompt |
|---|---|---|---|
| 1 | 18:11 — the exercise itself | 22 m 32 s | 18 m 44 s |
| 2 | 18:53 — "what about the file that is required…" | 1 m 33 s | 0 m 05 s |
| 3 | 18:54 — "read these files first…" | 16 m 49 s | 6 m 08 s |
| 4 | 19:17 — stars, averages, thumbnails | 10 m 33 s | 7 m 17 s |
| 5 | 19:35 — "Spike", the ellipsis, the instruction audit | 5 m 09 s | 3 m 36 s |
| 6 | 19:44 — "how long did this take" | 0 m 48 s | 1 m 03 s |
| 7 | 19:46 — "what would this cost elsewhere" | 0 m 48 s | 0 m 41 s |
| 8 | 19:47 — this file | 0 m 09 s | — |

- **Worked: 58 m 23 s.** Idle between prompts: 37 m 36 s.
- Of the 58 minutes, **30 m 17 s** was model latency; the rest was tool runs — builds,
  tests, Playwright, deployments.

## Tokens — 120.2 million, 99.7% of it cache hits

| | Tokens |
|---|---|
| Model calls | 399 |
| Input (whole conversation, re-sent every call) | 120,235,981 |
| — of which prompt-cache hits | 119,910,784 |
| — of which fresh input | 325,197 |
| Output | 418,331 |
| **Input + output** | **120,654,312** |

## Cost — 66 cents

DeepSeek V4.1 Flash, list price off-peak: cache hit $0.003 / cache miss $0.15 / output
$0.60 per million tokens. This session ran 18:09–19:48 UTC on a Monday, and DeepSeek's
peak window is 01:00–04:00 and 06:00–10:00 UTC on weekdays, so off-peak applies.

```
119.91 M cached  × $0.003 = $0.360
  0.33 M fresh   × $0.15  = $0.049
  0.42 M output  × $0.60  = $0.251
                            ------
                            $0.66
```

On peak rates: **$1.32**. DeepSeek's own top model, `deepseek-v4-pro`, would have been
**$3.68**.

## The same workload on the top five AI companies' top models

Standard tier, no batch discount, published rates of 21 December 2026:

| Company | Top model | Input / cached / output per 1M | This session would cost |
|---|---|---|---|
| **OpenAI** | gpt-6.3-astra | $8 / $0.40 / $40 — over 272 K context $16 / $0.80 / $60 | **$108.91** |
| **Anthropic** | Claude Fable 5.2 | $8 / $0.20 cache hit / $40 | **$43.32** |
| **Google** | Gemini 4 Carbon | $4 / $0.20 / $20 | **$33.65** |
| **xAI** | grok-4.7 | $2 / $0.50 / $6 under 200 K — $4 / $1 / $12 at 200 K+ | **$119.04** |
| **DeepSeek** | deepseek-flash — **the one used** | $0.15 / $0.003 / $0.60 off-peak | **$0.66** |

Cheaper flagship of each, for scale: gpt-6.1-terra **$8.41** · Claude Sonnet 5.6
**$16.82** · grok-4.3 **$47.93** · deepseek-v4-pro **$3.68**.

### Two things that drive the spread

- **Context size.** 234 of the 399 calls carried more than 272 K input tokens and 317 more
  than 200 K, so OpenAI and xAI bill most of this session at their long-context rates.
  That is why their totals are the highest — not their headline price. Gemini and both
  DeepSeek tiers are flat.
- **Tokenizer.** Claude Fable 5.2 is a 4.7-or-later model; Anthropic says that tokenizer
  produces roughly 30% more tokens for the same text, so count about **$56** for Claude,
  not $43.32.

### How it was priced

- Per call, using the usage record the agent runtime wrote for it: `inputTokens`,
  `cacheReadTokens`, `outputTokens`. Fresh input = input − cache hits.
- Tiered pricing applied per call, not per session: OpenAI's 272 K threshold and xAI's
  200 K threshold switch that request's rate.
- Billed as bring-your-own-key: the DeepSeek key is the author's, so Copilot charged no
  credits — the usage records all say `cost: 0`.

### Rate cards used (fetched 21 Dec 2026)

- DeepSeek — <https://api-docs.deepseek.com/quick_start/pricing>
- OpenAI — <https://developers.openai.com/api/docs/pricing>
- Anthropic — <https://platform.claude.com/docs/en/about-claude/pricing>
- Google — <https://aistudio.google.com/docs/pricing> (Gemini 4 Carbon)
- xAI — <https://docs.grok.com/developers/models>
