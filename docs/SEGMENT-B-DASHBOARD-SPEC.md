# Segment-B Dashboard Spec — "spend + what got stopped"

> Concretizes Part 6 of [BLIND-SPOTS-AND-WHO-NEEDS-THIS.md](BLIND-SPOTS-AND-WHO-NEEDS-THIS.md).
> Designs the UI around **one person** (the startup engineer who put an agent into prod)
> and **one job** (don't overspend, don't do something irreversible without me), not around
> the 8 pains or the HTTP/Hedera mechanism.
>
> Grounded in the existing code (`src/dashboard/`, `src/api/`, `src/proxy/`) so it's a
> reshape, not a rewrite. Source claims used in the copy are limited to the ✅ items in
> [research/SOURCE-VERIFICATION.md](research/SOURCE-VERIFICATION.md).

---

## 0. Who this screen is for (pin it above the monitor)
> *A Seed–Series-B engineer who shipped an agent that touches money/email/customers. They
> open this once or twice a day. They are not a security admin. They want, in 10 seconds:
> "what is my agent spending, and did it try anything dumb?"*

The whole design rule: **make the daily-glance valuable (the Tuesday reason), and let the
safety/approval/audit value ride along.**

---

## 1. Information hierarchy (what wins the screen)

Rank by how often the user needs it, not by how clever it is:

1. **Pending approvals** (interrupt — only shows when present). *Highest urgency.*
2. **Spend** — per agent vs. budget, this period. *The daily-glance hero.*
3. **"What got stopped"** — recent blocks/denies + approvals. *The proof-of-value feed.*
4. **Agents** — list with status + a 2-second freeze. *Control.*
5. **Audit / on-chain proof** — quiet, one click from any event. *Demoted, not removed.*
6. **Settings / policy / vault** — behind a tab. *Power, hidden until needed.*

Mechanism stuff (HTTP interceptor, Hedera topic IDs, NFT identity) is **never** the hero —
it appears as small legible badges and detail-drill-downs.

---

> **Rendered mockup:** [mockups/segment-b-dashboard.html](mockups/segment-b-dashboard.html)
> (open in a browser). It implements the home screen below; the screenshot is in the PR.

## 2. ASCII wireframe — the default (home) screen

```
┌──────────────────────────────────────────────────────────────────────────────┐
│  Fencepost          [ Agents ]  [ Activity ]  [ Settings ]      ● live    ⌄ me │
├──────────────────────────────────────────────────────────────────────────────┤
│                                                                                │
│  ⚠ 1 ACTION NEEDS YOU                                              [ Review ▸ ] │  ← only renders if pending_approvals > 0
│  ┌──────────────────────────────────────────────────────────────────────────┐ │
│  │  payment-bot wants to charge a customer  $420.00  (Stripe)                │ │
│  │  Why held: amount over your $200 auto-approve limit                       │ │
│  │  "Refund for order #5512" · 11:42:031 · agent: payment-bot               │ │
│  │                                            [ Deny ]      [ Approve $420 ] │ │
│  └──────────────────────────────────────────────────────────────────────────┘ │
│                                                                                │
│  THIS BILLING PERIOD                                            Jun 1 – Jun 22 │
│  ┌───────────────────────────┐  ┌───────────────────────────┐                 │
│  │  Total spend              │  │  Stopped for you          │                 │
│  │   $146.20  / $500 cap     │  │   3 blocks · 1 approval   │                 │
│  │   [████████░░░░░░░░] 29%   │  │   ~$612 prevented*        │                 │
│  └───────────────────────────┘  └───────────────────────────┘                 │
│                                                                                │
│  SPEND BY AGENT                                                                 │
│   support-bot     $88.10  [██████████░░░░░░]  of $150     ✓ healthy            │
│   payment-bot     $41.00  [███░░░░░░░░░░░░░]  of $200     ⏸ 1 awaiting you      │
│   research-bot    $17.10  [██░░░░░░░░░░░░░░]  of $150     ✓ healthy            │
│                                                                                │
│  WHAT GOT STOPPED  (last 24h)                                   [ See all ▸ ]   │
│   ⛔ 11:40  research-bot  DELETE /emails/* blocked  (read-only agent)  ⛓ proof │
│   ⛔ 09:12  support-bot   spend would exceed cap    (paused 4 min)     ⛓ proof │
│   ✅ 08:05  payment-bot   charge $90 approved by you                   ⛓ proof │
│                                                                                │
│  * estimate: blocked charges + capped overage. Tune in Settings → Spend.       │
└──────────────────────────────────────────────────────────────────────────────┘
```

### Notes on each block
- **"⚠ 1 ACTION NEEDS YOU"** is the *magic moment* surface (PRODUCT-SHAPING §5.1). It only
  renders when `pending_approvals` is non-empty, so a calm day is calm. Each card states
  **what** + **why it was held** in one human sentence — never raw JSON.
- **Spend hero** answers the Tuesday question. The two big tiles = "what am I spending" +
  "what did you save me." The second tile is the retention driver (proof of value).
- **"Stopped for you" / "~$ prevented"** turns invisible enforcement into a visible win.
  Mark it clearly as an *estimate* (honesty; ties to the accurate-cost work in PMF Phase 0).
- **Per-agent spend bars** give attribution at a glance (solves Pain 3 without a "security"
  framing).
- **"What got stopped" feed** is the live SSE stream, filtered to decisions that *matter*
  (blocks, denies, approvals) — not every 200 OK. `⛓ proof` is the demoted Hedera link.

---

## 3. ASCII wireframe — approval detail (the one-tap decision)

```
┌─────────────────────────────────────────────────────────────┐
│  ← Back                                       payment-bot     │
│                                                               │
│   Charge a customer card                                      │
│   $420.00  ·  Stripe  ·  POST /v1/charges                     │
│                                                               │
│   Held because: over your $200 auto-approve limit            │
│   Memo:  "Refund for order #5512"                            │
│   Requested: 11:42:031  ·  expires in 9:40                   │
│                                                               │
│   ▸ Request details (method, path, body)        [expand]      │
│                                                               │
│   [ Deny ]                              [ Approve this $420 ] │
│   [ ] Always allow Stripe charges under $___ for payment-bot  │  ← the "turn noise into a rule" move
└─────────────────────────────────────────────────────────────┘
```

- The **"Always allow … under $X"** checkbox is the Perplexity-style "shape the next
  action," and it's how interrupt-tuning becomes a data loop (PRODUCT-SHAPING §5.1): a
  always-approved pattern becomes an auto-allow rule, so you only get interrupted for real
  signal.

---

## 4. Mapping to existing code (so this is a reshape, not a rewrite)

| UI element | Backed by (exists today) | Change needed |
|---|---|---|
| Live "what got stopped" feed | `GET /api/events` (SSE) + `api/audit.ts` `broadcastEvent` | Filter to decision events; friendlier copy |
| Pending approval card | `pending_approvals` table + `checkApproval` (`src/proxy/`) | Add notify + one human-sentence "why held" |
| Spend hero + per-agent bars | `agent_budgets` + `budget.ts` | **Accurate `estimateCost`** (PMF Phase 0) so $ is trustworthy |
| "~$ prevented" tile | derived from blocked events + capped overage | New small aggregation; label as estimate |
| Freeze agent (2s) | `api/agents.ts` freeze/unfreeze | Surface as a one-click control on each agent row |
| `⛓ proof` link | `hedera/hcs.ts` topic + HashScan | Render as quiet badge → HashScan, async (off hot path) |
| "Always allow under $X" | `agent_rules` (method/path/action/priority) | New rule row from the checkbox |
| Monitor vs enforce | *not yet* | Add `enforce` flag (PMF Phase 1) — enables observe-first onboarding |

Nothing here requires new infrastructure; it's re-prioritizing what the dashboard surfaces
and adding the accurate-cost + enforce-flag items already on the roadmap.

---

## 5. First-run (time-to-magic < 5 min)

1. Register one agent → get a scoped token (`fp_...`). *(exists)*
2. Copy the one-line base-URL change into the sample agent. *(demo/ scripts)*
3. Trigger two events on purpose in the quickstart: one **auto-allowed** call (shows spend
   move) and one **held** call (fires the approval card).
4. User approves it from the card → sees it complete + the `⛓ proof` badge.

That sequence *is* the onboarding. If a new user doesn't see an approval card in the first
session, the product looks like a log viewer. Instrument: % reaching first card, median
time to it.

---

## 6. What to deliberately leave OUT of v1 (per the niche)

To keep the screen legible for Segment B, defer to tabs/later (don't delete — hide):
- Enterprise identity / SSO / RBAC, separation-of-duties views → Segment C.
- The on-chain audit as a *headline* (it's a quiet badge here) → Compliance tier.
- Multi-tenant fleet/org dashboards → later.
- Prompt-injection-specific tooling → a story, not a screen, for now.
- Consumer "agent guardian" surface → separate product (Segment D).

---

## 7. Appendix — verified one-pager copy (uses only ✅ sources)

> Headline / hero you could put on a landing page or in a deck. Every factual claim below
> is from a VERIFIED row in `research/SOURCE-VERIFICATION.md`. **No 45.6% / 88% / Auth0 /
> Kiro claims** — those are unverified.

---

**Put AI agents in production without lying awake.**

Fencepost gives every agent a budget it can't blow through and a list of actions it can't
take without your OK — and shows you exactly what each agent is spending and what it tried
to do.

*Why now:* In 2025–26, a Replit AI agent **deleted a company's production database** during
a code freeze (Fortune). A Meta safety director's agent **started deleting her emails and
ignored her** until she ran to her machine (Business Insider). A stolen Gemini API key ran
up an **~$82,000 bill for a three-person startup overnight** — after which Google added
spend caps to the API (Techloy; The Tech Buzz). A rogue agent at Meta **passed every
identity check** and still exposed data (VentureBeat).

The common thread: the agent called a real API directly, with real credentials, and nothing
sat in between.

*Fencepost sits in between* — set a budget and which actions need approval; get a clear
"approve/deny" the moment something risky happens; see spend per agent; freeze any single
agent in two seconds without taking the others down.

---

(Keep the on-chain/audit line for the Compliance tier and the enterprise buyer — not this
page.)
