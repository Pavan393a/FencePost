# Fencepost — Product-Market Fit Strategy

> Purpose: turn the Fencepost hackathon idea into a product someone will pay for and keep using.
> This document is opinionated on purpose. It is grounded in the code in this repo
> (`src/`), not just the PRD. Where the doc disagrees with `HACKATHON-PRD.md`, the
> disagreement is intentional and called out.

---

## 0. TL;DR

- **The idea is real, the market is real, and the timing is good.** "Agents act in
  production with one over-privileged key and no audit trail" is a genuine, growing
  pain. The category (non-human / agent identity & access) is being created right now.
- **The current framing is too broad to find PMF.** "Identity and access control layer
  for *every* agent and *every* service" is a platform pitch. Platforms are sold, not
  found. You find PMF with a **wedge**: one buyer, one painful workflow, one
  undeniable "before/after."
- **The recommended wedge: "Approvals + spend control + audit for agents that take
  irreversible or costly actions"**, sold to the **eng/platform owner shipping the
  agent**, starting with **LLM spend + a single high-stakes action provider** (send
  email / make payment / write to prod). This is the part of the product that is most
  built (`checkApproval`, `checkBudget`, the live audit feed) and most emotionally
  resonant ("the agent almost emailed the wrong customer").
- **The "no API key, point your agent at us" full-proxy model is the biggest PMF risk,
  not the biggest selling point.** Being a man-in-the-middle for *all* provider traffic
  is a huge trust, latency, reliability, and compliance ask. Lead with a model that
  earns trust incrementally (audit/observe first → guardrail high-stakes calls →
  optionally broker credentials later).
- **Hedera is a great hackathon hook and a real differentiator for one specific buyer
  (regulated / compliance-driven), but for most buyers it is a distraction.** Make the
  blockchain audit trail an *optional, value-add tier*, not the headline. Sell the
  outcome ("provable, tamper-evident audit you can hand an auditor"), not the
  mechanism.

If you only do one thing after reading this: **pick the wedge, get 3–5 design partners
who are actively shipping agents, and instrument whether they keep the approval +
spend-guard turned on after week one.** That retention signal is your PMF needle.

---

## 1. What Fencepost actually is today (grounded in the code)

This matters because PMF claims have to match reality. Reading the source:

| Capability | Where it lives | State |
|---|---|---|
| Per-agent scoped token (`fp_live_...`) | `api/agents.ts`, `proxy/identity.ts` | Built |
| Per-agent encrypted credential vault (AES-256-GCM, keyed per agent) | `crypto/vault.ts`, `agent_vault` | Built |
| Reverse proxy to providers (LLM + generic `/proxy/:service`) | `server.ts`, `proxy/forward.ts` | Built |
| Per-service scope check | `proxy/scope.ts`, `agent_scopes` | Built |
| Budget / spend cap per agent | `proxy/budget.ts`, `agent_budgets` | Built (cost estimate is rough) |
| Method+path policy rules (allow / require_approval / deny) | `proxy/approval.ts`, `agent_rules` | Built |
| Human-in-the-loop approval w/ live dashboard (SSE) | `api/approvals.ts`, `api/events.ts`, `dashboard/` | Built |
| Freeze / unfreeze / revoke | `api/agents.ts` | Built |
| Agent "types" with sensible default rules (email/shopping/payment/slack/...) | `AGENT_TYPES` in `api/agents.ts` | Built |
| OAuth connect (Google) | `api/oauth.ts` | Partial |
| Hedera HCS audit topic per agent | `hedera/hcs.ts` | Built (testnet) |
| Hedera HTS identity NFT (mint on create / burn on revoke) | `hedera/hts.ts` | Built (testnet) |
| Hedera Scheduled Tx for approvals | `hedera/scheduled.ts` | Partial |
| Credential rotation | — | Not built |

**Takeaway:** The control plane (identity → scope → budget → approval → forward → audit)
is genuinely implemented end-to-end. The product is much closer to "demoable MVP" than
the PRD's self-assessment suggests. The gap to PMF is **not** "build more features" — it
is **focus, trust model, and proof of retained value.**

---

## 2. The core PMF question

> Who has this pain so badly that they will (a) route real traffic through a startup's
> proxy, (b) pay for it, and (c) still be using it in 90 days?

Everything below is an attempt to answer that concretely instead of "everyone building
agents."

---

## 3. Ideal Customer Profile (ICP)

Rank candidate buyers by *pain intensity × ability to adopt today × willingness to pay*:

### Tier 1 — Best wedge: **Teams shipping customer-facing or money-moving agents at a startup / scale-up (Seed–Series B)**
- **Who:** The engineer / eng lead / platform owner who put the agent into production.
- **Why now:** They already had (or are one incident away from) a scary moment — an
  agent that spent too much, emailed the wrong person, deleted the wrong record, or
  looped on an expensive model.
- **Why they can adopt:** Small enough to change a base URL in an afternoon, no
  procurement gauntlet, no security review that blocks a proxy on day one.
- **Willingness to pay:** High *if* you frame it as "insurance against the incident you
  almost had" + "the spend dashboard your finance person keeps asking for."

### Tier 2 — Highest ACV but slow: **Regulated enterprises (fintech, healthcare, legal) adopting agents**
- This is where the **Hedera / tamper-evident audit** story actually sells: SOC2 / HIPAA
  / auditor wants provable, non-repudiable "who approved this action and when."
- But: long sales cycles, security review will scrutinize the full-proxy model hard, and
  they will ask "why blockchain and not WORM storage / our SIEM?" Have an answer (see §8).
- **Strategy:** Don't start here, but design the audit/approval data model so an
  enterprise can later flip on the compliance tier without re-architecture.

### Tier 3 — Developers of agent frameworks / platforms (sell as embedded infra)
- e.g. companies building vertical agents who need to give *their* customers guardrails.
- Higher leverage (one integration, many end users) but you're now infra-for-infra and
  the buyer wants an SDK/library, not a hosted proxy. Park this until the wedge works.

**Recommendation:** Anchor everything on **Tier 1**. Write the landing page, the docs,
the demo, and the pricing for that person.

---

## 4. The wedge: pick the sharpest pain, not the platform

The PRD pitches the full platform: identity + scoping + rotation + budget + approval +
on-chain audit across Gmail/Stripe/Slack/OpenAI/etc. That's the 3-year vision. To *find*
PMF, lead with the single most undeniable job:

> **"Stop your agents from doing expensive or irreversible things without a human — and
> get a clean, exportable record of every decision."**

Two concrete, emotionally resonant entry points (ship one, not both):

1. **Spend guardrail for LLM agents** (lowest friction, broadest)
   - "Set a budget per agent. When it's about to blow it, we stop it and ping you."
   - Wedge because *everyone* running agents has felt or feared a runaway token bill.
   - Already built: `checkBudget`, cost estimation, live cost card on the dashboard.
   - **Required upgrade:** real, accurate cost accounting per model (the current
     `estimateCost` is a rough hardcoded table — see §9). Spend control is only credible
     if the number is right.

2. **Human approval for one high-stakes action** (highest emotional pull)
   - "Your agent can draft all day. Before it *sends*, *charges*, or *deletes*, you
     approve in one click — and it's logged forever."
   - Already built: `agent_rules` + `checkApproval` + SSE approval feed + the email demo.
   - Wedge because the failure mode is concrete and scary and the "after" is delightful.

**Why a wedge beats the platform:** a wedge gives you a one-sentence pitch, a 2-minute
demo, a single integration step, and a crisp retention metric. The platform gives you a
deck. PMF is found with the former.

---

## 5. Positioning & messaging

### Current positioning (from README/PRD)
"Fencepost is the identity and access control layer for AI agents." — accurate but
abstract; it sounds like IAM, which makes the buyer think "big project, security review,
later."

### Recommended positioning (wedge-first)
> **"Guardrails for AI agents in production. Set budgets and require human approval for
> risky actions — with an audit trail you can prove."**

Messaging ladder:
- **Hook (the fear):** "Your agent has one API key and full access. One bad loop and it
  emails the wrong customer or runs up a $4k bill — and you find out after."
- **Promise (the relief):** "Fencepost sits in front of your agent. You set the rules.
  Risky actions wait for your approval. Spend stops at your cap. Every decision is
  logged and exportable."
- **Proof (the magic moment):** the live approval card popping up in the dashboard the
  instant the agent tries to send — and the one-click approve that completes the action.
- **Differentiator (for those who care):** "Tamper-evident audit — every decision is
  anchored on a public ledger, so you can prove what happened to an auditor or customer."

Keep "identity and access control layer" as the **category/vision** line lower on the
page, not the headline.

### Name the magic moment
PMF products have one. For Fencepost it is: **the approval card appears in real time and
you stop (or allow) the agent with one click, and there's a verifiable receipt.** Build
the whole first-run experience to deliver that moment in under 5 minutes.

---

## 6. Competitive landscape (be honest about it)

Fencepost sits at the intersection of several crowded-but-fragmenting categories. You
are not alone; you win by being *the agent-native, approval-and-audit-first* option.

| Category | Examples | How Fencepost is different / at risk |
|---|---|---|
| LLM gateways / proxies | LiteLLM, Portkey, Helicone, Cloudflare AI Gateway, OpenRouter | They do spend tracking + routing well already. **Risk:** they add approval + policy. **Edge:** they're LLM-only; Fencepost spans *action* providers (Stripe/Gmail/Slack) + human approval. Don't try to out-gateway the gateways on LLM features — win on the action/approval layer. |
| Secrets managers / vaults | HashiCorp Vault, Doppler, Infisical, AWS Secrets Manager | They store secrets; they don't sit in the request path enforcing per-action policy or human approval. Fencepost's vault is a *means*, not the product. |
| Agent/non-human identity & auth | WorkOS, Okta, Auth0, Stytch (Connected Apps), Descope (agentic), Aembit, Astrix, Token Security | This is the category that will consolidate. Well-funded. **Edge:** they're identity-centric and enterprise-sales-led; Fencepost's wedge (budget + one-click approval + bottoms-up dev adoption) can land before procurement does. |
| API gateways / PEPs | Kong, Pomerium, Cloudflare | General-purpose, not agent-aware, no human-approval UX, no spend semantics. |
| Agent frameworks' native guardrails | LangGraph, OpenAI Agents SDK guardrails, Anthropic MCP + permissions | **Biggest long-term threat:** guardrails move into the framework. **Edge:** frameworks guard *their* runtime; Fencepost is framework-agnostic and sits at the network boundary, so it covers the messy reality of multiple frameworks + raw API calls + the human approval workflow + cross-agent audit. |
| Observability for agents | LangSmith, Langfuse, Braintrust, Arize | They *observe*; they don't *enforce* or *approve*. Natural "land with observe, expand to enforce" overlap — and a natural acquirer set. |

**Strategic implications:**
1. Your defensible center is **enforcement + human approval + provable audit**, not
   "proxy" or "secrets" or "LLM cost" (each of those has incumbents).
2. The fastest path is **"observe → guardrail"**: many buyers will accept a read-only /
   audit deployment first, then turn on enforcement once they trust it. The architecture
   should support a "monitor mode" (log decisions, don't block) — cheap to add, big for
   adoption.
3. Assume frameworks commoditize *basic* guardrails. Stay ahead on the **cross-cutting**
   value: works across frameworks + raw calls, one approval inbox, one audit you can
   export and prove.

---

## 7. The full-proxy trust problem (the #1 PMF risk) and how to de-risk it

The PRD's headline — *"Users never provide API keys. Fencepost holds the provider
credentials"* — is elegant but it is the **hardest possible adoption ask**:
- You become a single point of failure for *all* provider traffic (latency, downtime,
  egress).
- You hold every customer's most sensitive secrets (Stripe, Gmail) — a giant breach
  blast radius and a security-review blocker.
- It's an all-or-nothing switch: the buyer must trust you with everything on day one.

**De-risk by making trust incremental — three deployment modes:**

1. **Monitor mode (no traffic interception):** ingest decisions/events via SDK or
   logs; Fencepost records and provides the audit + spend dashboard. Zero blast radius.
   *Land here.*
2. **Guardrail mode (proxy only the risky calls):** route just the high-stakes
   providers/endpoints (send/charge/delete) through Fencepost for approval + policy; let
   read-only and LLM traffic go direct (or through your existing gateway). Smaller blast
   radius, clear value.
3. **Broker mode (full vault, the current model):** Fencepost holds all credentials and
   proxies everything. Highest value, highest trust — *expand here once earned.*

This converts "rip-and-replace, trust us with everything" into a ladder. It also gives
sales a natural land-and-expand motion and gives security teams an on-ramp.

Concretely in the codebase, monitor/guardrail modes mostly already fall out of the
existing middleware chain (`identity → scope → budget → approval → forward`): add a
per-agent/per-rule "enforce vs observe" flag so a decision can be *logged but not
blocked*, and allow agents to be scoped to only a subset of providers.

---

## 8. Hedera: differentiator or distraction?

Honest read: **for the hackathon it's the point; for PMF it's a feature for one segment.**

- **Where it genuinely wins:** regulated buyers who need *non-repudiable, tamper-evident,
  independently verifiable* proof of "who approved which action when." A signed,
  ordered, externally-anchored record is a real compliance asset (and a better story
  than "trust our database"). The Scheduled-Transaction-as-approval-signature idea is
  legitimately novel.
- **Where it's a distraction / liability:** most Tier-1 buyers don't care *how* the
  audit is tamper-evident; they care that it exists, is searchable, and is exportable.
  Leading with "blockchain" can trigger skepticism ("crypto?") and questions you don't
  want in a first call. Latency/availability of on-chain writes must never be in the hot
  path (the code already logs HCS async/non-blocking — keep it that way, always).

**Recommendation:**
- Default product talks about **"tamper-evident, exportable audit trail."** Mechanism is
  an implementation detail.
- Package the on-chain anchoring + per-action cryptographic approval proof as the
  **Compliance tier** value (Tier-2/enterprise). That's also where pricing power is.
- Have a crisp answer to "why ledger vs. WORM/SIEM": *independent verifiability without
  trusting Fencepost or the customer's own infra* — an auditor can verify the record
  without taking anyone's word. That's the one-liner.
- Keep all ledger writes off the request hot path (async, best-effort, reconciled).

---

## 9. Roadmap to PMF, mapped to concrete code changes

Sequenced by "what unblocks the wedge + retention," not by what's fun.

### Phase 0 — Make the wedge demo undeniable (days)
- **Accurate spend accounting.** Replace the hardcoded `estimateCost` table in
  `proxy/forward.ts` with a maintained per-model price map (and capture real token usage
  from responses). Spend control loses all credibility if the dollar figure is wrong.
- **Monitor mode flag.** Add an `enforce` boolean on rules/agents so decisions can be
  *logged without blocking*. Unlocks the "observe first" adoption path (§7).
- **5-minute first-run.** A scripted quickstart that, from `npm run dev`, registers an
  agent, points a sample agent at the proxy, triggers an auto-allow + a held approval,
  and shows the live card. (The `demo/` scripts are close; make them zero-config.)

### Phase 1 — Make it keepable (weeks)
- **Notifications outside the dashboard.** Approvals are worthless if no one is staring
  at the tab. Add Slack/email/webhook on `PENDING_CREATED`. This is likely the single
  biggest retention lever.
- **Approval ergonomics.** Mobile-friendly approve/deny link, expiry/auto-deny TTL on
  pending requests (schema has `created_at`; add timeout + default action), and reason
  capture on deny.
- **Real budgets.** Periodic reset (`reset_at` exists but isn't enforced), soft/hard
  caps, and alerting at thresholds (80/100%).
- **Credential rotation** (the PRD's missing piece) — only matters once Broker mode is
  in real use; sequence it after the wedge, not before.

### Phase 2 — Make it sellable / expandable (weeks–months)
- **Multi-tenant + workspaces + roles.** Today it's single-tenant; SaaS needs orgs,
  members, RBAC on who can approve.
- **Compliance tier.** Audit export (CSV/JSON), retention policy, and the on-chain
  verification report as a packaged deliverable. This is the upsell.
- **More action adapters** driven by *design-partner pull*, not a checklist. Add the
  provider your first 3 customers actually use.
- **SDK / framework hooks.** Thin wrappers for the popular agent frameworks so adoption
  is one import, not a base-URL swap (lowers integration friction for Tier-3 later).

> **Anti-roadmap (resist these until the wedge retains):** building every provider
> adapter, full credential-rotation infra, marketplace/“policy templates” store, and
> heavy on-chain features beyond audit anchoring. They feel like progress and delay PMF.

---

## 10. Pricing critique

The PRD's tiers (Starter $29 / Growth $99 / Enterprise $500) are priced like a dev tool,
but the *value* is risk reduction and compliance — which is priced like insurance.

- **Per-action / per-agent metering is fine for the low end** but caps your upside. The
  value of *preventing one bad payment* or *passing one audit* dwarfs "10k actions."
- **Recommended shape:**
  - **Free / self-host (this repo):** single workspace, monitor + guardrail, community
    support. Drives bottoms-up adoption — the wedge needs zero-friction trials.
  - **Team (usage-based, ~$50–200/mo+):** notifications, multiple members, real budgets,
    hosted. Priced on agents + actions but with generous limits.
  - **Compliance/Enterprise (talk to us, $1k–5k+/mo):** on-chain anchored audit,
    verification reports, SSO/RBAC, retention, SLAs. This is where Hedera earns money.
- **Land on the spend/approval value, expand on compliance.** Don't anchor the whole
  business on $29.

---

## 11. Riskiest assumptions & how to validate them (do this *before* building more)

PMF is found by killing assumptions, not shipping features. In priority order:

1. **"Teams will route real traffic through a third-party proxy."**
   - *Test:* offer Monitor mode to 5 design partners. If even read-only/log-only is a
     no, the whole model needs rethinking. If yes, measure how many upgrade to Guardrail.
2. **"Human approval is wanted, not just admired."**
   - *Test:* turn approvals on for one risky action per design partner. **Do they keep
     it on after a week, or disable it as annoying?** This is the make-or-break signal.
   - Watch the failure mode: approvals that interrupt too often get turned off. The
     product must make the *right* things require approval and nothing else (good
     defaults per `AGENT_TYPES` is a head start).
3. **"Spend control is a paid job-to-be-done, not a free dashboard feature."**
   - *Test:* would they pay for the budget cap alone? If not, it's a feature, and
     approval/compliance must carry the price.
4. **"The audit trail is valued; the blockchain is not a blocker."**
   - *Test:* in demos, does "tamper-evident audit" create pull? Does "blockchain" create
     friction? Adjust messaging accordingly.

**Design-partner motion:** 3–5 teams actively shipping agents, weekly contact, you
operate it with them. Instrument: integration time, approvals kept-on rate, spend caught,
weekly active approvers, and 4-week retention of *enforcement* (not just login).

---

## 12. How you'll know you have PMF

Leading indicators (in order of trustworthiness):
1. **Enforcement retention:** % of design partners still *blocking/approving* (not just
   logging) after 4 weeks. Target: most of them, unprompted.
2. **Pull, not push:** they ask for *more* providers/agents to be put behind Fencepost.
3. **"Incident saved" stories:** at least one partner can name a bad action Fencepost
   stopped or a bill it capped.
4. **Willingness to pay** when the free limits are hit, without a discount fight.
5. **Word of mouth:** a partner refers another team without you asking.

Lagging: conversion, net revenue retention, logo retention.

---

## 13. One-page summary

- **Idea:** sound and well-timed; code is a real MVP, not vapor.
- **Problem:** framing is too broad. Win with a **wedge**, not a platform pitch.
- **Wedge:** budgets + one-click human approval + provable audit for **risky agent
  actions**, sold to the **eng owner shipping the agent**.
- **Trust:** don't demand full-proxy on day one. Ladder: **Monitor → Guardrail →
  Broker.**
- **Hedera:** sell the outcome ("provable audit"), package the mechanism as the
  **Compliance tier**; keep it off the hot path.
- **Build next:** accurate spend, monitor-mode flag, out-of-dashboard notifications,
  approval TTLs. Resist the adapter/rotation/marketplace rabbit holes.
- **Validate:** 3–5 design partners; the needle is **"do they keep enforcement on after
  a week and refuse to turn it off."**

---

*This is a strategy document, not a spec. It reflects the state of the code in this repo
at the time of writing and is meant to be argued with and revised as design-partner
evidence comes in.*
