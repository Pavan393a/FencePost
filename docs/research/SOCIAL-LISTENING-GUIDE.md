# Social-Listening Tracker — How to Use It

> Companion to [../IS-IT-WORTH-BETTING-ON.md](../IS-IT-WORTH-BETTING-ON.md) (Part 3).
> Two ready-to-fill sheets live next to this file:
> - `social-listening-tracker.csv` — one row per pain artifact you find.
> - `weekly-rollup-template.csv` — one row per week, summarizing the tracker.
>
> Import either CSV into Google Sheets / Excel (File → Import). Delete the `EX*` /
> `DELETE_*` example rows before you start.

The goal: turn your Reddit/Quora/HN habit into a **dataset** that answers one question —
*is this a painkiller people will pay for, or just a thing people complain about?* You
answer that by counting **demand**, not complaints.

---

## The weekly routine (about 60–90 min/week)

1. **Search** the sources below using the rotating strings. ~30–45 min.
2. **Log** every relevant artifact as one row in `social-listening-tracker.csv`.
3. **Reach out** on the 2–3 highest-severity / highest-demand rows (reply or DM). 15 min.
4. **Roll up** the week into one row of `weekly-rollup-template.csv`. 5 min.
5. Every 4 weeks, read the rollup trend → feed it into the keep/reshape/kill criteria in
   the betting doc.

Consistency beats volume. 15 good rows/week for 8 weeks >> a one-time 200-row scrape.

---

## Column reference (`social-listening-tracker.csv`)

| Column | What goes in it | Why it matters |
|---|---|---|
| `id` | Sequential ID (1, 2, 3…) | Reference rows in conversations. |
| `date_found` | When *you* logged it (YYYY-MM-DD) | Tracks your cadence. |
| `source_platform` | Reddit / HackerNews / Quora / X / Discord / GitHub / Other | Where the buyers cluster. |
| `source_detail` | Subreddit, repo, channel, etc. | Find the richest veins to revisit. |
| `url` | Direct link to the post/comment | Proof; lets you re-find and cite it. |
| `date_of_post` | When the pain was *posted* | Is the pain recent and recurring? |
| `author_type` | developer / business-buyer / consumer / unknown | **Tells you who the real ICP is** (may differ from your assumption). |
| `pain_category` | overspend / irreversible-action / no-audit / over-permission / security / approval-missing / other | The frequency map of *which* problem dominates. |
| `what_happened` | One-line summary | Skimmable. |
| `provider_involved` | OpenAI / Anthropic / Replit / MCP / custom / … | Which ecosystems feel the pain. |
| `severity_1to5` | 1 = mildly annoyed · 3 = lost real money/time · 5 = major loss / fired / data destroyed | Painkiller-ness signal (PMF). |
| `signal_type` | complaint / workaround-built / asked-if-tool-exists / would-pay | The *kind* of evidence. |
| `demand_score_0to3` | **0** = complaint only · **1** = wants a solution · **2** = built a hack to prevent it · **3** = explicit willingness to pay | **The single most important column.** Only 1–3 count toward PMF. |
| `engagement` | upvotes / comments / reactions | Proxy for how widespread the pain is. |
| `verified` | yes / no / hearsay | Keep anecdotes honest (per the betting doc). |
| `candidate_form_factor` | proxy / spend-firewall / mcp-gov / compliance / consumer-guardian | Which Fencepost wedge this evidence supports. |
| `outreach_status` | none / replied / DM'd / waitlist-signup / interviewed | Bridges listening → warm conversation. |
| `quote` | Verbatim words (reuse in landing pages/demos) | Real language > your paraphrase. |
| `notes` | Anything else | — |
| `follow_up` | Next action for this row | Keeps it actionable. |

---

## The two numbers that decide everything

1. **Demand rate** = rows with `demand_score >= 2` ÷ total rows.
   - High demand rate = painkiller. Low (lots of complaints, ~no demand) = vitamin → the
     betting doc's "kill / rethink" signal.
2. **ICP clarity** = the dominant `author_type`.
   - If it comes back **consumer**, the consumer "agent-guardian" form factor deserves a
     test, even though your current build is B2B. *Let the data pick the wedge.*

Also watch `candidate_form_factor` and `pain_category` distributions — the mode of those
two columns is, literally, your wedge recommendation backed by evidence.

---

## Where to look (by intent)

- **Pain & horror stories:** r/LocalLLaMA, r/OpenAI, r/ClaudeAI, r/AI_Agents,
  r/artificial, r/ChatGPTCoding, Hacker News, X/Twitter.
- **Builders who'd integrate:** r/SaaS, r/devops, r/ExperiencedDevs, framework Discords
  (LangChain, CrewAI, AutoGen), GitHub issues (search "spend", "rate limit", "guardrail",
  "permission", "human in the loop").
- **Buyers who'd pay:** r/cybersecurity, r/ITManagers, SOC2/compliance communities,
  fintech/healthcare forums.

## Weekly search strings (rotate the verbs)

`agent ran up bill` · `claude code deleted` · `openai api surprise bill` · `agent wiped` ·
`gave agent permissions overnight` · `human in the loop agent` · `limit agent spend` ·
`agent did something I didn't approve` · `mcp security` · `audit what my agent did` ·
`agent deleted database` · `cap AI agent cost`

---

## Turning a row into a (warm) conversation

The point of `outreach_status` is to climb the evidence ladder without cold interviews:
1. **Reply** on the thread with genuine help + "I'm building something that stops exactly
   this — would X have helped?" → mark `replied`.
2. **DM** the poster (they posted publicly; they're pre-qualified) → `DM'd`.
3. Send them a **fake-door / waitlist** link → `waitlist-signup`.
4. If they're game, a 15-min async chat → `interviewed`.

Every step is warm because *they* surfaced the pain first. That's the whole trick for
someone who dislikes cold outreach.

---

## `weekly-rollup-template.csv` columns

`week_of, artifacts_logged, new_demand_signals_score2plus, top_pain_category,
top_provider, top_candidate_form_factor, avg_severity, outreach_sent, replies_received,
waitlist_signups, decision_signal, notes`

Fill one row per week. After ~8 weeks the `decision_signal` column tells the story: rising
demand signals + a clear top form factor = double down; flat complaints with no demand =
rethink (see betting doc Part 6).
