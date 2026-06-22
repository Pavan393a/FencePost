# Is Fencepost Worth Betting On?

> Third in the series. [PRODUCT-MARKET-FIT.md](PRODUCT-MARKET-FIT.md) = *what to build and
> for whom*. [PRODUCT-SHAPING.md](PRODUCT-SHAPING.md) = *how to decide each feature*.
> This doc = *should you bet your time on this at all, how big can it get, how do you
> gather evidence without forcing yourself into endless cold interviews, and is it
> defensible when Anthropic/OpenAI already ship permission controls?*

This is written to be argued with. It deliberately separates **what we believe** from
**what is proven**, because the whole point of "is it worth betting on" is to stop
confusing the two.

---

## Part 0 — The honest framing of your own questions

You said three things that are exactly right and worth keeping front-of-mind:

1. **"Billion/trillion-dollar thinking is delusional but useful."** Correct. It is a
   *lens*, not a forecast. Its only job is to force the question *"what would have to be
   true for this to be enormous?"* — and then go check whether those things are becoming
   true. Use it to **size the prize and stress-test the shape**, then put it down.
2. **"The idea stays at the foundation, but the presentation may evolve."** This is the
   single most important instinct for a founder. The companies you admire all did this
   (Part 5). The skill is: **strong conviction on the problem, loose grip on the form
   factor.**
3. **"Talking to people is my barrier; I've been mining Reddit/Quora instead."** Good news:
   that is a *legitimate and underrated first step*, not a cop-out — if done
   systematically (Part 3). The bad news: it cannot be the *only* step forever (Part 3.4).
   I'll give you the lowest-friction bridge from "lurking" to "evidence."

---

## Part 1 — The bet-worthiness scorecard

Before market-sizing, run the idea through a rubric. Score each 1–5 honestly. A venture-
scale bet usually needs most of these at 4–5 (or a credible path to it). My honest scoring
of Fencepost *today* is in the last column — disagree and re-score it yourself, that's the
exercise.

| # | Test | Question | Fencepost (my honest read) |
|---|---|---|---|
| 1 | **Big market** | Could revenue plausibly reach $100M+/yr? | 4 — governance/identity for non-human actors maps onto huge existing budgets (IAM, security, compliance, FinOps). |
| 2 | **Why now** | What changed in the last 1–2 yrs that makes this possible *and* necessary now? | 5 — agents only *recently* got real tool-use/action ability (function calling, MCP, computer-use). The need did not exist in 2022. |
| 3 | **Growing fast** | Is the underlying thing (agents taking real actions) growing? | 5 — clearly, and accelerating. |
| 4 | **Painkiller / insurance** | Is it a must-have, or a nice-to-have? | 3 → 4 — today "insurance" (bought after a scare); becomes a painkiller as incidents get frequent. The overnight-overspend / agent-deleted-prod stories are this transition happening. |
| 5 | **10x better** | Is it dramatically better than the status quo (one shared key + nothing)? | 4 — going from "no control + no record" to "policy + approval + proof" is a step-change. |
| 6 | **Wedge → expansion** | Is there a narrow entry that expands into a platform? | 4 — spend+approval wedge → cross-provider governance → compliance. (PMF doc.) |
| 7 | **Defensibility** | Is there a moat once it works? | 3 — the contested one. See Part 4. Neutrality + separation-of-duties + data/network effects are the bets. |
| 8 | **Distribution** | Can you reach buyers cheaply? | 3 — bottoms-up dev adoption is plausible but crowded; needs a sharp wedge + content. |
| 9 | **Founder fit / will to grind** | Will *you* still care in 3 years, talk to users, and out-iterate? | *You answer this. It's the realest one.* |

**How to read it:** there are no 1s or 2s. The two 3s that matter — **defensibility (#7)**
and **painkiller-ness (#4)** — are exactly the two you already intuited as risks. That is
a *good* sign: the idea is worth betting on **if** you can move those two from 3 → 4, and
this doc is mostly about how (Part 3 proves #4, Part 4 addresses #7).

> Rule of thumb: bet on ideas where the weaknesses are **knowable and movable with
> evidence**, not where the *market itself* is the question. Here the market is not in
> doubt; the *form and the moat* are. That's a betting-worthy profile.

---

## Part 2 — The billion-dollar lens (size the prize, then put it down)

Do this top-down *and* bottom-up; if they disagree by 100x, your story is wrong somewhere.

### "What would have to be true" for Fencepost to be enormous
1. **Agents proliferate and take consequential actions with real money/data** (not just
   chat). — *Becoming true fast.*
2. **That world is multi-vendor and messy** (many models, frameworks, raw API calls), so a
   *neutral* control layer is needed rather than each platform's built-in. — *The crux
   bet; defend it in Part 4.*
3. **Someone is accountable** (security, finance, compliance, or the individual) and will
   pay to not get burned. — *Partly true now, more true after each public incident.*
4. **The control layer becomes the system of record** for "what agents did," accruing
   data/network effects. — *The moat bet.*

If all four hold, this is a "picks and shovels for the agent economy" bet — the kind that
produces category kings (think what Okta/CrowdStrike/Wiz/HashiCorp are to cloud, but for
agents). If only 1 and 3 hold, it's a useful tool, not a category — still a business, just
not a trillion-dollar one. **The whole bet rides on #2 and #4.**

### Bottom-up sanity check (do the arithmetic yourself)
`ARR ≈ (# orgs running agents in prod) × (% who buy governance) × (avg $/yr)`. Plug in
ranges, not points. The lens isn't the number; it's discovering *which input you're most
wrong about* — almost always "% who buy" (i.e., painkiller-ness, #4) — which tells you
what to validate next.

---

## Part 3 — Bridging "what we think" vs "what they want" (evidence without endless interviews)

This is your stated barrier, so it gets the most concrete treatment. The gap you named —
"the one aspect *we* want out of it vs. the aspect *other people* want" — is closed only
by evidence. Here's an evidence ladder from lowest-friction (where you already are) to
highest-fidelity, and you can climb it in order.

### 3.1 The evidence ladder
1. **Passive social listening** (you're here) — mine where people *already* complain.
2. **Active social listening** — search-and-reply where the pain is posted.
3. **Fake-door / landing page** — measure *intent to act*, not just complaints.
4. **Concierge / design partners** — do it manually for 3–5 real users.
5. **Instrumented product** (Monitor mode) — the highest-fidelity evidence of all.

You do **not** have to start with cold interviews. You start at rung 1 and let the people
who posted the pain pull *themselves* toward you.

### 3.2 Social-listening playbook (make your Reddit/Quora habit rigorous)
Right now it's anecdotal. Turn it into a dataset.

**Where to look (by intent):**
- *Pain & horror stories:* r/LocalLLaMA, r/OpenAI, r/ClaudeAI, r/AI_Agents, r/artificial,
  r/ChatGPTCoding, Hacker News (search "agent" + "bill"/"deleted"/"oops"), X/Twitter.
- *Builders who'd integrate:* r/SaaS, r/devops, r/ExperiencedDevs, framework Discords
  (LangChain, CrewAI, AutoGen), GitHub issues on agent frameworks (search "rate limit",
  "spend", "guardrail", "permission", "human in the loop").
- *Buyers who'd pay:* r/cybersecurity, r/ITManagers, compliance/SOC2 communities,
  fintech/healthcare forums.

**Search strings to run weekly** (rotate the verbs):
`agent ran up bill`, `claude code deleted`, `openai api surprise bill`, `agent wiped`,
`gave agent permissions overnight`, `human in the loop agent`, `limit agent spend`,
`agent did something I didn't approve`, `mcp security`, `audit what my agent did`.

**Tag every artifact you find into a simple sheet:**
`link | date | who (dev/biz/consumer) | what broke | severity (annoyed→fired) | did they
ask for a fix? | quote | provider involved`. After ~50 rows you'll have a *frequency and
intensity map* — that is the thing that moves scorecard #4 from a guess to evidence.

**Distinguish complaint from demand.** A complaint = "this sucked." Demand = "I'd pay
for / I built a hack to prevent / I'm asking if anything exists for this." Only the second
kind counts toward PMF. Count them separately.

> On the specific anecdotes you mentioned (the "Germany agent wiped the bank account
> overnight," the Growth-School-founder-built-an-app-overnight-with-Codex podcast): treat
> them as **artifacts to verify, not facts to repeat.** Find the primary source, log it,
> note if it's real or hearsay. Two well-sourced horror stories beat twenty vague ones —
> and you'll reuse the real ones in your landing page and demos. (One *verified* public
> example in this space: the widely reported July 2025 incident where an AI coding agent
> deleted a company's production database during a code freeze. Find and log the source;
> it's a perfect "this is why" artifact.)

### 3.3 The lowest-friction way to "talk to people" (for someone who hates interviews)
You can get 80% of interview value asynchronously:
- **Reply where they hurt.** On a horror-story thread, post a genuinely helpful comment +
  "I'm building a thing that stops exactly this — would something like X have helped?" The
  *reply* is your interview, and *they* came to *you*.
- **Show, don't ask.** Drop a 60-second Loom of the approval-card magic moment in the
  thread / a "Show HN". Reactions = data.
- **Fake-door landing page** with a waitlist + one question ("what almost went wrong with
  your agent?"). Signups are intent; the free-text answers are interviews you didn't have
  to schedule.
- **DM the posters.** People who *posted the pain publicly* are pre-qualified and usually
  happy to talk async. This is the gentlest possible "customer development."

The barrier isn't talking — it's *cold* talking. Let the pain-posters opt in, and the
conversation starts warm.

### 3.4 Why you still can't skip rung 4–5 forever
Social listening tells you the pain is real and frequent. It **cannot** tell you: will
they change a base URL / trust a proxy / pay / keep it on. Only design partners + an
instrumented product answer that (the PMF doc's "enforcement kept-on-rate"). So: mine
evidence to *justify* building Monitor mode, then let Monitor mode become your best
evidence. The ladder is the bridge between "what we think" and "what they want."

---

## Part 4 — Defensibility: "Isn't Anthropic/OpenAI already doing the permissions part?"

This is your sharpest fear and it deserves a sharp answer. Short version: **native
permissions are validation and building blocks, not a death sentence — *if* you position
as the neutral cross-vendor control plane and refuse to compete on "scoped Gmail access,"
which the platforms give away.**

### 4.1 What the platforms actually give you (and its limits)
Model providers are adding connector/tool permission scoping (e.g. Anthropic's Google/
Gmail connectors, OpenAI connectors, and the MCP permission model). Real and useful. But
each is **siloed and conflicted**:
- **Siloed to one model + one product + one provider's connectors.** Anthropic's Gmail
  scope governs *Claude inside Anthropic's product* talking to *Gmail*. It does **not**
  govern: your custom agents on the raw API, agents on OpenAI / open-source / local models,
  agents calling Stripe / internal tools / arbitrary HTTP, or your *fleet* of agents from
  one place.
- **No cross-vendor system of record.** There is no single, exportable, tamper-evident
  "here is everything every agent did across every model and API" — which is exactly what
  a security/compliance owner needs.
- **Conflict of interest.** A model provider's incentive is *more usage* (more tokens,
  more actions). The vendor whose product is "stop the agent / cap the spend / require a
  human" is structurally not the one selling you the tokens. (You don't ask the fox to run
  the henhouse audit.)
- **Permission ≠ governance.** "The model *can* only read Gmail" is access scoping. It is
  not: budget enforcement, human approval on irreversible actions, separation of duties
  (the person who *runs* the agent ≠ the person who *approves* its risky actions), or an
  independent audit. Those are different jobs.

### 4.2 The precedent (this exact pattern has played out before)
Every big platform ships native controls, and independent governance/security companies
still become huge **on top of and across** them:
- AWS/GCP/Azure all have **IAM** — yet **Okta** (identity), **Wiz/CrowdStrike** (security
  posture), **HashiCorp Vault** (secrets), **Datadog** (observability) are all large,
  independent companies. Why? **Cross-vendor reality, neutrality, separation of duties,
  and going deeper than the platform bothers to.**
- The bet is that *agents follow the same arc*: native primitives exist; a neutral,
  cross-vendor governance/identity/audit layer becomes the category king.

### 4.3 So what must Fencepost *uniquely* own (to keep #7 at 4–5)
Stop framing Fencepost as "scope what an agent can access" (platforms commoditize that).
Frame and build it as the things platforms structurally won't:
1. **Neutral & cross-vendor** — one control plane across all models, frameworks, and APIs.
   *This is the core moat bet; protect it in every decision.*
2. **Separation of duties** — control that lives with the *accountable human/team*,
   independent of the model doing the work. This is a *compliance requirement*, not a
   feature platforms will build against themselves.
3. **Human-approval + spend-enforcement UX** — deeper, better, and provider-agnostic than
   any single platform's afterthought. (Your "interrupt design," PRODUCT-SHAPING §5.1.)
4. **The system of record** — the exportable, tamper-evident, cross-agent audit. As it
   accumulates, it becomes the thing customers can't rip out (data gravity + compliance
   lock-in). *This is where the network/data-effect moat comes from.*
5. **Consume, don't fight, the primitives** — *use* MCP, OAuth scopes, and connector
   permissions as building blocks underneath Fencepost. Be the orchestration/governance
   layer *on top*, so every new platform primitive makes you stronger, not obsolete.

### 4.4 The honest risk (don't pretend it away)
If the world collapses to **one** dominant agent platform and its native governance is
"good enough," the neutral-layer thesis weakens. Your hedge: (a) bet that the world stays
multi-vendor (it has, for cloud, for 15+ years), (b) win the *compliance/separation-of-
duties* buyer who needs independence by law/policy, and (c) go so deep on approval+audit UX
that "good enough native" still loses to "actually great + neutral." Watch the leading
indicator: *are real teams running agents on >1 model/framework?* If yes, your thesis
holds.

---

## Part 5 — The evolution playbook (foundation stays, form factor evolves)

You're right that the form will likely change. Here's the pattern, with accurate examples,
and how to run it deliberately.

### 5.1 The pattern: "strong on problem, loose on form"
| Company | Started as | Became | What stayed (the foundation) |
|---|---|---|---|
| **Slack** | A game studio (Tiny Speck / *Glitch*) | Team chat | The internal real-time comms tool they built for themselves |
| **Instagram** | *Burbn*, a check-in app | Photo sharing | The one feature people actually used (photos) |
| **Discord** | Voice chat for gamers | Community platform for everything | Low-latency real-time voice/text |
| **Wispr** | A silent-speech / wearable input moonshot | **Wispr Flow** dictation software | The speech-input technology + the "speaking ≫ typing" insight |
| **Perplexity** | Search-over-data experiments + an early natural-language→SQL search demo (*not* glasses — that's a common mix-up) | An answer engine | Retrieval + LLM synthesis + obsession with trustworthy answers |

The lesson is not "pivot randomly." It's: **keep the core asset/insight; let the *form
factor and ICP* be chosen by where the pull is strongest.**

### 5.2 Fencepost's foundation (what must NOT change)
> *Autonomous agents are taking real, consequential actions; someone needs to set the
> rules, approve the dangerous ones, cap the cost, and prove what happened — independent
> of the model doing the work.*

That sentence is the bedrock. Everything below it is negotiable.

### 5.3 Candidate form factors to let the evidence choose between
Don't pick by taste — let Part 3's evidence map point at the loudest pain:
- **(a) Dev infra / proxy** (current) — for teams shipping agents. B2B, bottoms-up.
- **(b) "Spend firewall" for agents** — narrow wedge on the runaway-bill pain; easiest to
  explain, broadest top-of-funnel.
- **(c) MCP / connector governance layer** — ride the MCP wave; govern tool-use across
  servers. Rides "why now" hardest.
- **(d) Compliance/audit product** — for regulated buyers; highest ACV, slowest.
- **(e) Consumer/prosumer "agent guardian"** — *this is the one your evidence points at.*
  The overnight-overspend / "I gave my agent bank+email access while I slept" stories are
  **consumer** pain, posted by individuals, viscerally understandable, with an obvious
  magic moment ("it asked me before spending €X / sending that"). A consumer angle has
  worse monetization but far better distribution (the horror stories *are* the marketing).

You can hold the same foundation and test (b) or (e) as the *presentation* while keeping
(a) as the engine. **The product idea is the foundation; the wedge is an experiment.**

### 5.4 How to actually run the evolution (not thrash)
- **Quarterly thesis review**, not weekly thrash. Loose grip ≠ no grip.
- Pivot the **form** when evidence says a *different wedge* has more pull; do **not** pivot
  the **foundation** unless the foundation itself is invalidated (e.g., agents stop taking
  real actions — unlikely).
- Every candidate form factor must still pass the PRODUCT-SHAPING Part-4 checklist and
  point at the same foundation. If a "pivot" abandons the foundation, it's a new company,
  be honest about that.

---

## Part 6 — The decision: keep / reshape / kill, and what evidence flips it

Make the bet falsifiable. Pre-commit to what you'd need to see.

**Double-down signals (bet harder):**
- ≥ N well-sourced *demand* artifacts/month (not just complaints) in your evidence sheet.
- A fake-door landing page converting visitors → waitlist above a threshold you set now.
- 3–5 design partners who turn on enforcement *and keep it on* after 4 weeks (PMF doc §12).
- Teams in your evidence running agents on **>1 model/framework** (validates the neutral-
  layer thesis, scorecard #7).

**Reshape signals (same foundation, new form):**
- Pain is loud but the *buyer* is different than assumed (e.g., it's consumers/individuals,
  not eng teams) → test form factor (e) or (b).
- People want the *audit/proof* far more than the *blocking* (or vice-versa) → re-center
  the wedge.

**Kill / rethink signals (be willing to see them):**
- Lots of complaints but ~zero *demand* signals (no one builds hacks, asks for tools, or
  signs up) → it's a vitamin, not a painkiller; #4 was a 2, not a 3.
- Design partners try it and *disable enforcement* within a week, repeatedly → the core
  value isn't kept.
- The world visibly collapses to one platform whose native governance is genuinely
  sufficient → the neutral thesis (#7) breaks.

---

## One-page answer to "is it worth betting on?"

- **Yes, conditionally.** The market and the "why now" are not in doubt (scorecard #1–#5).
  The two real risks are the two you already sensed: **is it a painkiller (#4)** and **is
  it defensible (#7)** — both are *movable with evidence*, which is the profile of a
  betting-worthy idea (the market itself isn't the question).
- **Billion-dollar lens:** it's a "picks-and-shovels for the agent economy" bet; the prize
  is real *if* the world stays multi-vendor (#2) and Fencepost becomes the cross-agent
  system of record (#4). Use the lens to find your weakest input (almost certainly "% who
  pay") and go validate *that*.
- **Bridge inside-out vs outside-in** with the evidence ladder; you can stay in your
  comfort zone (Reddit/Quora) *if you make it rigorous* and then let pain-posters pull
  themselves into warm async conversations. You can't skip design partners + Monitor-mode
  telemetry forever.
- **Defensibility vs Anthropic/OpenAI:** their permissions = validation + building blocks.
  Own what they structurally won't: **neutral, cross-vendor, separation-of-duties
  governance + the system-of-record audit.** Consume MCP/OAuth, don't fight them.
- **Evolution:** keep the foundation ("control + proof for agents taking real actions"),
  let the *form* (proxy / spend-firewall / MCP-governance / compliance / consumer
  guardian) be chosen by where the evidence screams loudest. Your own anecdotes point at a
  consumer "agent guardian" angle worth a cheap test.

*Bet on it — but bet like a scientist: pre-commit to the evidence that would make you
double down, reshape, or walk away, then go get that evidence.*
