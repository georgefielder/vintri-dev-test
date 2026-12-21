# Easter egg — what building this cost

Not hidden, just a bit of fun: the numbers behind this take-home exercise. One Copilot
session, 21 December 2026, DeepSeek V4.1 Flash on the author's own API key.

Everything here was measured from the session's own event log, and every price is the
vendor's published rate card fetched the same day. Numbers are **as at 19:52 UTC**
(the session kept going after this file was written, so they drift a little).

## Time — 1 h 00 m 49 s of work, 0 h 37 m 38 s idle

The session ran **1 h 41 m 01 s** from start (18:09 UTC) to the prompt that asked for these
totals (19:50 UTC). Per prompt: what was worked, and the gap until the next prompt (the time
spent reading an answer and typing the next one).

| # | Prompt (UTC) | What it was | Worked | Idle until next |
|---|---|---|---|---|
| 1 | 18:11 | the exercise itself | 0 h 22 m 32 s | 0 h 18 m 44 s |
| 2 | 18:53 | “what about the file that is required…” | 0 h 01 m 34 s | 0 h 00 m 06 s |
| 3 | 18:54 | “read these files first…” | 0 h 16 m 49 s | 0 h 06 m 08 s |
| 4 | 19:17 | stars, averages, thumbnails | 0 h 10 m 33 s | 0 h 07 m 17 s |
| 5 | 19:35 | “Spike”, the ellipsis, the instruction audit | 0 h 05 m 09 s | 0 h 03 m 37 s |
| 6 | 19:44 | “how long did this take” | 0 h 00 m 48 s | 0 h 01 m 03 s |
| 7 | 19:46 | “what would this cost elsewhere” | 0 h 00 m 48 s | 0 h 00 m 41 s |
| 8 | 19:47 | the Easter egg file | 0 h 02 m 01 s | 0 h 00 m 01 s |
| 9 | 19:49 | keep the Easter egg out of the site and the PDF | 0 h 00 m 35 s | 0 h 00 m 01 s |
| | **Totals — 9 prompts** | | **1 h 00 m 49 s** | **0 h 37 m 38 s** |

**Sums: worked 1 h 00 m 49 s + idle 0 h 37 m 38 s = 1 h 38 m 27 s.** Add the 0 h 02 m 34 s between
the session starting and the first prompt and you have that 1 h 41 m 01 s of wall clock exactly.

Of the 1 h 00 m 49 s worked, **0 h 31 m 36 s** was model latency (the sum of the API call
durations); the rest was tool runs — builds, tests, Playwright, deployments.

## Tokens — 129.0 million, 99.7% of it cache hits

| | Tokens |
|---|---|
| Model calls | 420 |
| Input (whole conversation, re-sent every call) | 129,023,678 |
| — of which prompt-cache hits | 128,690,944 |
| — of which fresh input | 332,734 |
| Output | 434,016 |
| **Input + output** | **129,457,694** |

## Cost — 70 cents

DeepSeek V4.1 Flash, list price off-peak: cache hit $0.003 / cache miss $0.15 / output
$0.60 per million tokens. This session ran 18:09–19:52 UTC on a Monday, and DeepSeek's
peak window is 01:00–04:00 and 06:00–10:00 UTC on weekdays, so off-peak applies.

```
128.69 M cached  × $0.003 = $0.386
0.33 M fresh   × $0.15  = $0.050
0.43 M output  × $0.60  = $0.260
                            ------
                            $0.70
```

On peak rates: **$1.39**. DeepSeek's own top model, `deepseek-v4-pro`, would
have been **$3.91**.

## The same workload on the top five AI companies' top models

Standard tier, no batch discount, published rates of 21 December 2026:

| Company | Top model | Input / cached / output per 1M | This session would cost |
|---|---|---|---|
| **OpenAI** | gpt-6.3-astra | $8 / $0.40 / $40 — over 272 K context $16 / $0.80 / $60 | **$117.00** |
| **Anthropic** | Claude Fable 5.2 | $8 / $0.20 cache hit / $40 | **$45.76** |
| **Google** | Gemini 4 Carbon | $4 / $0.20 / $20 | **$35.75** |
| **xAI** | grok-4.7 | $2 / $0.50 / $6 under 200 K — $4 / $1 / $12 at 200 K+ | **$128.04** |
| **DeepSeek** | deepseek-flash — **the one used** | $0.15 / $0.003 / $0.60 off-peak | **$0.70** |

Cheaper flagship of each, for scale: gpt-6.1-terra **$8.94** · Claude Sonnet 5.6
**$17.87** · grok-4.3 **$51.54** · deepseek-v4-pro **$3.91**.

### Two things that drive the spread

- **Context size.** 255 of the 420 calls carried more than 272 K input tokens and 338 more
  than 200 K, so OpenAI and xAI bill most of this session at their long-context rates.
  That is why their totals are the highest — not their headline price. Gemini and both
  DeepSeek tiers are flat.
- **Tokenizer.** Claude Fable 5.2 is a 4.7-or-later model; Anthropic says that tokenizer
  produces roughly 30% more tokens for the same text, so count about
  **$59** for Claude, not $45.76.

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
