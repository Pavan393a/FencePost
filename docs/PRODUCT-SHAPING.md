# Shaping FencePost — A Research-Driven Product Process

> Companion to [PRODUCT-MARKET-FIT.md](PRODUCT-MARKET-FIT.md).
> That doc answers *"what should Fencepost be and for whom."*
> This doc answers *"how do you actually decide each feature"* — by reverse-engineering
> how Wispr Flow and Perplexity made specific product calls, extracting the repeatable
> method, and applying it to Fencepost feature by feature.

A note up front: Wispr Flow and Perplexity are **consumer / prosumer** products with a
visible, instant "magic moment." Fencepost is **developer / security infrastructure**.
The *method* of how they shaped features transfers cleanly. The *surface* does not — so
throughout, I translate each idea into infra terms and flag where the analogy breaks.

---

## Part 1 — The meta-process (what all three companies share)

Good product decisions are not taste; they are the output of a loop:

```
1. OBSERVE a sharp, specific friction (ideally one you feel yourself — dogfooding)
2. NAME the job-to-be-done and the ONE magic moment that resolves it
3. FORM a hypothesis: "if we do X, the user reaches the magic moment in < N seconds"
4. CONSTRAIN: what is technically/ethically/economically non-negotiable?
5. DESIGN the smallest thing that tests the hypothesis (default > setting, friction only where it earns trust)
6. INSTRUMENT one metric that proves it worked (usually time-to-magic or kept-on-rate)
7. WATCH real users (qualitative) + read the funnel (quantitative)
8. KEEP, KILL, or RESHAPE — then repeat
```

The two things beginners skip are **(2) naming a single magic moment** and **(6)
instrumenting kept-on-rate**. Everything below is an exercise in not skipping them.

---

## Part 2 — Case study: Wispr Flow

### Context: the pivot is itself the biggest product decision
Wispr started as **hardware** — a silent-speech / wearable input device. They pivoted to
**Wispr Flow**, desktop + mobile dictation software that integrates with *system-level
input fields* so you can speak into any app (confirmed: macOS/Windows/iOS/Android, iOS
ships as a third-party keyboard).

- **Observation:** the hardware was a moonshot; the *underlying* insight (speaking is
  3–4× faster than typing, and AI can clean it up) didn't need hardware.
- **Decision:** strip the idea down to the part that delivers value today and meets users
  where they already are — every text box they already use.
- **Principle → for Fencepost:** *the vision can be big; the wedge must be something that
  works inside the tools the user already has, with no behavior change.* (This is exactly
  the "Monitor → Guardrail → Broker" ladder in the PMF doc.)

### Decision A — Hold-to-talk on a hotkey (the "Fn button" you described)
You nailed the example: Flow doesn't listen until you **hold a key** (e.g. Fn); on
release it transcribes, cleans, and **injects** text into the focused field.

Decompose *how that decision gets made*:

| Step | For the hold-to-talk decision |
|---|---|
| Observation | Always-on mics feel creepy, drain battery, and mis-fire on background speech. Users won't trust an app that's "always listening." |
| Job-to-be-done | "Let me dictate *exactly when I mean to*, instantly, without a UI to click." |
| Constraint | Must be deterministic (no false activations), private (off by default), and zero-latency to start. |
| Design choice | **Deliberate friction**: a held physical key. Press = intent. Release = commit. No window, no button. |
| Why a *key* and not a button | The hand is already on the keyboard; a button would require eyes + a click. The key is the lowest-activation-energy *intentional* trigger. |
| Metric | Activation latency + false-activation rate + words dictated per day (retention). |

**The deep principle: add friction *exactly* where it converts into control, trust, and
intent — and remove it everywhere else.** Push-to-talk is *more* steps than always-on,
and that is the point. This is the single most transferable idea for Fencepost (see
Part 5, "interrupt design").

### Decision B — Auto-injection into the active field (remove the last step)
Flow doesn't show you the transcript in its own window and make you copy-paste. It
**types into wherever your cursor is.** The decision rule: *eliminate every step between
the magic and the user's actual goal.* The transcript was never the goal — the filled-in
message is.
- **Principle → for Fencepost:** the audit log is not the goal; *the resolved decision in
  the user's existing workflow* is. Don't make people live in your dashboard.

### Decision C — Clean up the speech (the magic is in the polish, not the transcription)
Filler-word removal, auto-punctuation, tone/format adaptation per app. Raw transcription
is a commodity; the **felt magic** is "I rambled and it came out as a clean message."
- **Principle → for Fencepost:** raw "we logged a request" is a commodity. The felt magic
  is *"it caught the one dangerous thing and asked me, and left everything else alone."*
  Polish = good defaults so the right things (and only those) surface.

### Decision D — The trust cost they had to pay
Reviews flagged that the app can read keystrokes → security concern. A capture-everything
product *must* pre-empt the trust question.
- **Principle → for Fencepost:** you are literally a man-in-the-middle for credentials and
  traffic. Trust is not a feature, it's the precondition. (Reinforces the PMF doc's
  trust-ladder + "keep secrets off-chain, ledger off the hot path.")

---

## Part 3 — Case study: Perplexity

### Context: also a pivot, also toward a single magic moment
Founded Aug 2022; launched the search engine Dec 7, 2022. Before the answer engine, the
team built search-over-structured-data experiments (a well-known early demo translated
natural language into SQL over a Twitter dataset). They converged on one thing: **ask a
question, get a direct, cited answer.**

### Decision A — Inline citations on every answer (the trust-defining call)
ChatGPT existed and hallucinated. Perplexity's defining decision was to **cite sources
inline** on every answer.
- **Observation:** the job of *search* is not "a fluent paragraph" — it's "an answer I can
  *trust and verify*."
- **Decision:** make verifiability a first-class, always-on UI element, not an afterthought.
- **Principle → for Fencepost:** when the JTBD is *trust* (search; or "prove what my agent
  did"), **verifiability must be in the default surface, not buried.** This is the honest
  case *for* Fencepost's audit/HashScan link on every decision — but only if it's one
  click and legible, like a citation, not a raw tx hash.

### Decision B — Follow-ups & related questions (shape the next action)
Search is iterative. Perplexity suggests follow-ups, turning one query into a session.
- **Principle → for Fencepost:** after an approval, suggest the next control action
  ("always allow this pattern?", "set a budget alert?"). Shape the next step instead of
  dead-ending.

### Decision C — Copilot / Pro Search (progressive depth, opt-in)
Default = fast simple answer. Power mode = interactive, asks clarifying questions,
multi-step — **behind an explicit toggle** so the simple path stays simple.
- **Principle → for Fencepost:** simple default (sane per-type rules), power behind
  discovery (custom rules, multi-step approvals, compliance export). Don't make the
  first-run user configure a policy engine.

### Decision D — Speed and the single box
They protected one-box simplicity and answer speed obsessively. The product *resists*
features that slow the magic.
- **Principle → for Fencepost:** the proxy must add ~no latency on the hot path; the
  dashboard must show the *one* thing that needs you (a pending approval), not 40 widgets.

---

## Part 4 — The transferable principles (the decision checklist)

When proposing *any* Fencepost feature, it must pass this checklist (this is the reusable
artifact — pin it to your PR template):

1. **What friction did we *observe* (not imagine)?** Whose, doing what, when?
2. **What is the one magic moment** this serves, and does it speed time-to-magic?
3. **Meet them where they are** — does it work inside tools/flows they already use, with
   minimal behavior change?
4. **Friction-on-purpose test:** does any added step convert into trust/control/intent? If
   not, delete the step.
5. **Default > setting:** is the right behavior the default, with power behind discovery?
6. **Verifiability where trust is the job:** is proof in the default surface, one click,
   legible?
7. **The kept-on metric:** what single number proves users *kept it on* (not just tried
   it)? For Fencepost that's **enforcement retention** (PMF doc §12).
8. **Trust cost:** what new trust does this demand, and how do we pre-empt the objection?

---

## Part 5 — Applying the method to Fencepost, feature by feature

### 5.0 First, name the JTBD and the magic moment (do this before any feature)
- **JTBD (Tier-1 buyer):** *"Let my agent run in production without me lying awake about
  the one expensive or irreversible thing it might do — and let me prove what it did."*
- **The magic moment:** the agent tries something risky → a clear approval card appears in
  real time in a place I already watch → I approve/deny in one tap → it completes → there's
  a verifiable receipt. (Built today via `checkApproval` + SSE feed + the email demo —
  the raw material for the magic moment already exists.)
- **The kept-on metric:** % of design partners still *enforcing* (blocking/approving, not
  just logging) after 4 weeks, and how often they hit "approve" vs. disable the rule.

### 5.1 The "Fn-button" of Fencepost = **interrupt design** (your most important decision)
Wispr's hold-to-talk decided *when the product activates*. Fencepost's equivalent is
**when do you interrupt a human for approval, and when do you stay invisible.** Get this
wrong in either direction and you die:
- Interrupt too often → users disable approvals (the make-or-break failure in the PMF doc).
- Interrupt too rarely → the agent does the scary thing → you provided no value.

**How to make this decision the way Wispr made hold-to-talk — with research, not taste:**
1. **Observe:** instrument *every* agent action in **Monitor mode** (log, don't block) for
   3–5 design partners. Now you have ground truth on what agents actually do and how often.
2. **Classify by reversibility × cost × blast-radius:** rank real actions. Sending email,
   charging a card, deleting prod data = high. Reads, drafts = low.
3. **Find the natural "Fn-key" boundary:** the line where users *want* to be asked. Likely
   "writes/sends/charges/deletes above a threshold," not "everything."
4. **Make it a deliberate, legible interrupt** (like press-and-hold = intent): the approval
   card shows exactly *what* and *why it was held*, with one-tap approve/deny — never a
   wall of JSON.
5. **Default rules per agent type** (already in `AGENT_TYPES`) are your starting hypothesis;
   tune them from Monitor-mode data, not from a meeting.
6. **Metric:** approve-rate per rule. A rule approved ~100% of the time is **noise** — auto-
   allow it (offer "always allow this pattern," the Perplexity follow-up move). A rule
   denied sometimes is **signal** — keep it. This turns interrupt-tuning into a data loop.

> This single section is the highest-leverage product work you can do. It is your
> hold-to-talk moment.

### 5.2 Activation energy / first-run (the Perplexity "single box" lesson)
- **Decision:** time-to-first-magic must be < 5 minutes from `npm run dev`. A zero-config
  quickstart: register an agent → point a sample agent at the proxy → trigger one auto-
  allow + one held approval → watch the card pop. (The `demo/` scripts are 80% there.)
- **Research to run:** watch 5 new users do the quickstart on a call. Where do they stall?
  That stall *is* your roadmap. (Classic "watch, don't ask.")
- **Metric:** % who reach the first approval card; median time to it.

### 5.3 Auto-injection lesson → meet users in Slack/email, not your dashboard
- Wispr injects into the active field; Perplexity lives in the browser. Approvals that
  require staring at a dashboard tab will be missed → product looks broken.
- **Decision:** deliver the approval card to **where the user already is** (Slack/email/
  webhook with approve/deny buttons). Likely your biggest retention lever (PMF doc Phase 1).
- **Research:** ask design partners where they'd *want* to be pinged; default to their
  busiest channel.

### 5.4 Citations lesson → make the proof legible (and quiet)
- Today every decision can link to HashScan. Treat it exactly like a Perplexity citation:
  **present, one click, human-legible** ("Verified on-chain ✓ → view"), not a raw
  `0.0.x@...` hash.
- **Friction-on-purpose check:** the proof must add **zero** latency to the agent's hot
  path (already async — keep it). Verifiability is for the human, not the agent.

### 5.5 Progressive depth lesson → simple default policy, power behind discovery
- Default: per-type sane rules + a budget. Power (custom method/path rules, multi-step
  approval, compliance export) appears *after* the user has felt the value — never on the
  first screen. This is Copilot/Pro-Search packaging applied to a policy engine.

### 5.6 Accurate spend (the "polish" lesson)
- Raw transcription is a commodity; *clean output* is the magic. Raw "we counted tokens"
  is a commodity; a **trustworthy dollar number** is the magic. Replace the hardcoded
  `estimateCost` table with a maintained per-model price map (PMF doc Phase 0). A wrong
  number destroys the credibility of the whole spend-guard.

---

## Part 6 — The research toolkit (how to actually generate the evidence)

You can't shape features without inputs. Use these, cheapest-first:

1. **Dogfood.** Put a real Fencepost-guarded agent in your *own* workflow. Most of Wispr's
   and Perplexity's early calls came from the founders feeling the pain daily.
2. **Monitor-mode telemetry.** The richest, cheapest source: real agent behavior with no
   blocking. This is what makes the interrupt-design decision (5.1) data-driven instead of
   a guess. *Build this first* — it is research infrastructure, not just a feature.
3. **5-user watch sessions.** Screen-share the quickstart with 5 target users. Don't ask
   "do you like it"; watch where they stall and what they say out loud.
4. **Design-partner loop (3–5 teams).** Weekly contact, you operate it with them. Track:
   integration time, approve-rate per rule, **enforcement kept-on-rate**, incidents caught.
5. **Fake-door / concierge tests.** Before building (e.g.) compliance export, add the
   button → measure clicks → manually fulfill the first few by hand. Validate demand before
   code.
6. **Funnel instrumentation.** time-to-first-approval, monitor→guardrail→broker conversion,
   4-week enforcement retention.
7. **Win/loss + objection logging.** Every "no" or "why blockchain?" is a data point for
   messaging (PMF doc §8).

**Rule:** never let a feature past the Part-4 checklist without naming *which* of these
inputs justifies it.

---

## Part 7 — A sequenced shaping roadmap (learn-before-build)

Each step is "research → decision → smallest build → metric," in dependency order:

1. **Build Monitor mode** (log-only `enforce=false` flag) → *research infra*. Metric:
   actions captured per partner.
2. **Use Monitor data to set the interrupt boundary (5.1)** → decide default rules from
   real reversibility/cost data. Metric: approve-rate per rule.
3. **Make accurate spend (5.6)** → credible budgets. Metric: $ error vs. provider invoice.
4. **Out-of-dashboard notifications (5.3)** → approvals get answered. Metric: median time-
   to-approve; missed-approval rate.
5. **Legible proof + one-click verify (5.4)** → trust surface. Metric: clicks on verify.
6. **Tighten first-run to <5 min (5.2)** → adoption. Metric: % reaching first card.
7. **Progressive power features (5.5)** behind discovery → expansion. Metric: monitor→
   guardrail→broker conversion.
8. **Compliance tier** (fake-door first) → revenue. Metric: willingness-to-pay at limit.

> Notice the order: you *instrument before you decide*, *decide before you build*, and the
> very first thing you build (Monitor mode) exists to make the *second* decision (interrupt
> design) evidence-based. That sequencing is the whole point — it's how Wispr knew
> hold-to-talk beat always-on, and how Perplexity knew citations beat a prettier paragraph.

---

## One-page summary

- **The method** (Part 1 + Part 4 checklist) is what transfers from Wispr/Perplexity —
  observe a real friction, name one magic moment, add friction only where it buys
  trust/intent, default > setting, verifiability where trust is the job, and measure
  **kept-on-rate**.
- **Wispr's lesson:** the *hold-to-talk* decision = deliberate, intentional invocation. For
  Fencepost that maps to **interrupt design** — *when to pull a human in* — which you must
  derive from **Monitor-mode data**, not taste. This is your #1 product decision.
- **Perplexity's lesson:** when the job is trust, make **verification first-class** (cited
  answers → legible on-chain proof), keep the **default simple**, and shape the next action.
- **Sequencing:** Monitor mode → interrupt boundary → accurate spend → notifications →
  legible proof → fast first-run → progressive power → compliance. Instrument before you
  decide; decide before you build.

*This is a process document. Its job is to make every future Fencepost feature decision
defensible with evidence, the way Wispr Flow and Perplexity made theirs.*
