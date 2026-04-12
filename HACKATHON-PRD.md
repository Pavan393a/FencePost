# Fencepost — Product Requirements Document
**Track:** Agentic Society — AI agents that act, transact, and coordinate on Hedera
**Submission:** Hedera Hackathon 2026

---

## The Core Idea

Startups often begin with one shared API key for an AI agent, then reuse that same key as more agents are added. Over time, every bot in the stack ends up sharing the same credentials, full access, and no clear audit trail.

**How Fencepost works:**
Fencepost unbundles access by giving each agent scoped permissions and automatic credential rotation. Teams can see what each bot can access, what it has accessed, and when — all from one dashboard. A Gmail drafting bot can have read-only access, while a payments workflow can get time-limited Stripe access. If one agent behaves unexpectedly, it can be frozen instantly without affecting the rest of the stack.

---

## The Problem

Every company starts with one API key. Each agent gets it because it's easy. That same small decision gets repeated ten times until every agent has full access to everything. Nobody was negligent — the infrastructure for granular control simply didn't exist yet.

AI agents today take real actions in the real world:
- A **Gmail agent** reads, replies, deletes, sends emails on your behalf
- A **shopping agent** browses, adds to cart, and purchases
- A **calendar agent** books meetings, cancels events, invites people
- A **Slack agent** sends messages, posts announcements, creates channels

Without any control layer:
- Agents spend unlimited money — no budget cap, no enforcement
- Agents take irreversible actions — deleted emails, sent messages, completed purchases — you find out after
- There is zero proof of what the agent decided, why, or when
- One compromised agent credential = full access to everything

**Fencepost creates the infrastructure that didn't exist.**

---

## The Solution

Fencepost is the **identity and access control layer for AI agents**.

It sits between every agent and the real-world services it uses. Every action the agent tries to take — read an email, send a message, make a purchase, delete a file — passes through Fencepost first.

Fencepost asks three questions in under 1ms:
1. **Who is this agent?** (Identity)
2. **Is it allowed to do this?** (Policy)
3. **Does this need human approval first?** (Control)

Every decision — allowed or blocked — is written permanently to Hedera. Not a log that can be deleted. A blockchain record anyone can verify.

**Users never provide API keys.** Fencepost holds the provider credentials. Users register an agent, get a scoped token, and point their agent at Fencepost. That's the entire integration.

---

## System Architecture

### The Six Layers

```
┌─────────────────────────────────────────────────────────────────────┐
│                        DASHBOARD UI                                 │
│  Admin interface — agents, rules, approvals, audit log              │
└────────────────────────────┬────────────────────────────────────────┘
                             │ HTTP
┌────────────────────────────▼────────────────────────────────────────┐
│                        API GATEWAY                                  │
│  Central entry point — agent auth, token exchange, admin actions    │
└──────┬──────────────────────┬──────────────────────┬───────────────┘
       │                      │                      │
┌──────▼──────┐   ┌──────────▼──────────┐  ┌───────▼────────────────┐
│  IDENTITY   │   │   POLICY ENGINE     │  │   CREDENTIAL BROKER    │
│  SERVICE    │   │                     │  │                        │
│             │   │  Evaluates:         │  │  Stores provider       │
│  Per-agent  │   │  - Scopes           │  │  secrets encrypted     │
│  non-human  │   │  - Budget limits    │  │  off-chain             │
│  identities │   │  - Time windows     │  │                        │
│             │   │  - Action rules     │  │  Issues scoped         │
│  Linked to: │   │  - Human approval   │  │  runtime credentials   │
│  - Owner    │   │    requirements     │  │  to agents             │
│  - Scopes   │   │                     │  │                        │
│  - State    │   │  Returns:           │  │  Rotates secrets       │
│             │   │  ALLOW / DENY /     │  │  without agent         │
│             │   │  PENDING_APPROVAL   │  │  disruption            │
└─────────────┘   └──────────┬──────────┘  └────────────────────────┘
                             │
┌────────────────────────────▼────────────────────────────────────────┐
│                     HEDERA AUDIT PIPELINE                           │
│                                                                     │
│  Every security-relevant event → HCS topic (ordered, timestamped)  │
│  Every audit query           → Mirror Node REST API                │
│                                                                     │
│  Events: AGENT_CREATED · SCOPE_GRANTED · ACCESS_DENIED ·           │
│          ACCESS_GRANTED · TOKEN_ROTATED · AGENT_FROZEN ·           │
│          HUMAN_APPROVED · HUMAN_DENIED · BUDGET_EXCEEDED           │
└─────────────────────────────────────────────────────────────────────┘
```

---

## Data Flow — Atom by Atom

### Flow 1: Agent Registration

```
User clicks "New Agent" in Dashboard
          │
          ▼
POST /api/agents  { name, owner, budget_usd }
          │
          ├── Identity Service
          │     └── Generate unique agent ID
          │     └── Generate scoped token: fp_live_xxxxx
          │
          ├── Hedera HTS
          │     └── Mint identity NFT
          │           metadata: agent_id | name | owner | created_at
          │           serial number = permanent on-chain identity
          │
          ├── Hedera HCS
          │     └── Create per-agent audit topic
          │           topic_id = 0.0.xxxxxxx (every call logs here)
          │
          ├── App Database
          │     └── INSERT agents (id, name, owner, token, nft_serial, topic_id)
          │     └── INSERT agent_budgets (agent_id, limit_usd, spent_usd=0)
          │
          └── Return to user:
                {
                  token: "fp_live_xxxxx",        ← give this to your agent
                  endpoint: "https://fencepost.io",
                  hedera_proof: "hashscan.io/topic/0.0.xxxxx"
                }
```

### Flow 2: Agent Makes an Action (Auto-Approved)

```
Agent sends HTTP request to Fencepost
  POST https://fencepost.io/gmail/v1/messages
  Authorization: Bearer fp_live_xxxxx
  Body: { ... gmail payload ... }
          │
          ▼
  CHECK 1 — IDENTITY (0.1ms)
  ─────────────────────────────────────────────
  Look up fp_live_xxxxx in app database
  → Found: agent "email-assistant", owner "acme"
  → Not revoked, not frozen
  → Attach agent record to request context
  → PASS
          │
          ▼
  CHECK 2 — POLICY ENGINE (0.1ms)
  ─────────────────────────────────────────────
  Action: POST to /gmail/v1/messages (READ — list messages)
  Rule for this agent: GET /gmail/* = AUTO_ALLOW
  → PASS
          │
          ▼
  CHECK 3 — BUDGET (0.1ms)
  ─────────────────────────────────────────────
  spent_usd ($2.40) < limit_usd ($10.00)
  → PASS
          │
          ▼
  CREDENTIAL BROKER
  ─────────────────────────────────────────────
  Retrieve real Gmail OAuth token from encrypted vault
  Decrypt with agent-specific key
  → Real credential ready (never exposed to agent)
          │
          ▼
  FORWARD TO PROVIDER
  ─────────────────────────────────────────────
  POST https://gmail.googleapis.com/gmail/v1/messages
  Authorization: Bearer [real OAuth token]
  → Real API call executes
  → Response received
          │
          ▼
  AUDIT — HEDERA HCS (async, non-blocking)
  ─────────────────────────────────────────────
  Submit to agent's HCS topic:
  {
    event: "ACCESS_GRANTED",
    agent_id: "email-assistant",
    service: "gmail",
    endpoint: "/v1/messages",
    method: "POST",
    decision: "allow",
    ts: "2026-04-11T21:14:15Z"
  }
  → consensus_timestamp assigned by Hedera
  → tx_id: 0.0.8595999@1775942048.836128937
          │
          ▼
  RETURN TO AGENT
  ─────────────────────────────────────────────
  Real Gmail API response
  Header: X-Fencepost-Proof: hashscan.io/tx/...
  Total added latency: ~1ms
```

### Flow 3: Agent Makes an Action (Needs Human Approval)

```
Agent sends:
  POST https://fencepost.io/gmail/v1/messages/send
  Authorization: Bearer fp_live_xxxxx
  Body: { to: "client@company.com", subject: "Invoice", body: "..." }
          │
          ▼
  CHECK 1 — IDENTITY ✓
  CHECK 2 — POLICY ENGINE
  ─────────────────────────────────────────────
  Action: POST to /gmail/v1/messages/send  (SEND email — irreversible)
  Rule: POST /gmail/*/send = REQUIRE_HUMAN_APPROVAL
  → HOLD
          │
          ▼
  CREATE PENDING REQUEST
  ─────────────────────────────────────────────
  INSERT pending_approvals:
  {
    id: "req_abc123",
    agent_id: "email-assistant",
    action: "Send email",
    details: { to, subject, body_preview },
    status: "pending",
    created_at: now
  }

  Agent receives immediately:
  HTTP 202 Accepted
  {
    status: "pending_approval",
    request_id: "req_abc123",
    message: "Action requires human approval"
  }
          │
          ▼
  NOTIFY HUMAN (real-time via SSE)
  ─────────────────────────────────────────────
  Dashboard shows yellow row:
  "email-assistant wants to send an email to client@company.com"
  [Approve] [Deny]
          │
          ├── Human clicks APPROVE
          │     │
          │     ├── Hedera Scheduled Transaction signed
          │     │     → approval is on-chain, not just logged
          │     │
          │     ├── Credential broker retrieves Gmail token
          │     ├── Email sent to real Gmail API
          │     ├── HCS event: HUMAN_APPROVED
          │     └── Agent polled → receives success response
          │
          └── Human clicks DENY
                │
                ├── HCS event: HUMAN_DENIED (with human's account ID)
                └── Agent polled → receives 403 Forbidden
```

### Flow 4: Budget Exceeded

```
Agent request arrives
  CHECK 3 — BUDGET
  spent_usd ($98.50) + estimated_cost ($5.00) > limit_usd ($100.00)
  → BLOCK immediately
          │
          ▼
  HCS event: BUDGET_EXCEEDED
  Agent receives: HTTP 429 { error: "budget_exceeded", spent: 98.50, limit: 100.00 }
  Dashboard: budget bar turns red, alert shown
```

---

## Component Map

### 1. Identity Service
Every agent is a first-class non-human identity:

```
agent: {
  id:          "email-assistant-prod"       unique, immutable
  name:        "Email Assistant"
  owner:       "acme-corp"
  token:       "fp_live_xxxxx"              scoped, revocable
  nft_serial:  42                           Hedera HTS — permanent
  topic_id:    "0.0.8598152"               Hedera HCS — per-agent audit log
  status:      active | frozen | revoked
  created_at:  timestamp
}
```

Agents are isolated. Revoking one agent does not affect others. The NFT burn is permanent — even if the database is deleted, Hedera proves the agent existed and was revoked.

### 2. Policy Engine
Evaluates rules at request time. Rules are set per-agent by the human owner:

```
Rules for "email-assistant":
  GET  /gmail/*               → AUTO_ALLOW
  POST /gmail/*/messages      → AUTO_ALLOW    (draft)
  POST /gmail/*/messages/send → REQUIRE_APPROVAL
  DELETE /gmail/*             → REQUIRE_APPROVAL
  *   /gmail/*                → AUTO_ALLOW    (fallback)

Rules for "shopping-bot":
  GET  /products/*            → AUTO_ALLOW
  POST /cart/*                → AUTO_ALLOW
  POST /checkout  amount<$20  → AUTO_ALLOW
  POST /checkout  amount>$20  → REQUIRE_APPROVAL
  POST /checkout  amount>$100 → DENY (never)
```

### 3. Credential Broker
Stores provider secrets encrypted off-chain. Agent never sees real credentials:

```
Agent holds:       fp_live_xxxxx         (Fencepost token, worthless outside Fencepost)
Vault holds:       Gmail OAuth token     (encrypted AES-256-GCM, keyed per agent)
                   OpenAI API key
                   Stripe secret key
                   ...any provider

On request:        vault decrypts → forwards to provider → re-encrypts → never stored in memory
```

### 4. Hedera Audit Pipeline

**HCS — Hedera Consensus Service**
Every security-relevant event is a message on the agent's HCS topic:

```
Event types:
  AGENT_CREATED      → new agent registered
  SCOPE_GRANTED      → permission added
  SCOPE_REVOKED      → permission removed
  ACCESS_GRANTED     → action auto-approved
  ACCESS_DENIED      → action blocked (scope/budget/rule)
  PENDING_CREATED    → action held for human approval
  HUMAN_APPROVED     → human clicked approve (+ their account ID)
  HUMAN_DENIED       → human clicked deny   (+ their account ID)
  BUDGET_EXCEEDED    → spending limit hit
  AGENT_FROZEN       → agent suspended by admin
  AGENT_REVOKED      → agent permanently decommissioned, NFT burned
  TOKEN_ROTATED      → credential rotated
```

Each event payload:
```json
{
  "event":        "ACCESS_GRANTED",
  "workspace_id": "acme-corp",
  "agent_id":     "email-assistant",
  "service":      "gmail",
  "endpoint":     "/v1/messages",
  "method":       "GET",
  "decision":     "allow",
  "scope_used":   "gmail.readonly",
  "actor":        "system",
  "policy_ver":   "v2",
  "ts":           "2026-04-11T21:14:15Z"
}
```

**Mirror Nodes — Query Layer**
Dashboard does not hit consensus nodes directly. All historical queries go through Mirror Node REST API:

```
GET https://testnet.mirrornode.hedera.com/api/v1/topics/{topicId}/messages
  → returns all events for this agent in order

Supports:
  - Compliance exports (all events in date range)
  - Anomaly detection (rate of denied vs approved)
  - Spend analytics (total cost by agent by day)
  - Audit reports for SOC2 / ISO 27001
```

**HTS — Agent Identity NFTs**
```
On registration:  mint NFT  → serial N = this agent exists on Hedera
On revocation:    burn NFT  → serial N gone, cryptographic proof of decommission
Anyone can query: "show all agents ever created by acme-corp" → Hedera answers, not Fencepost DB
```

**Scheduled Transactions — Human Approval**
```
Human approval is not just a log entry.
It is a Hedera Scheduled Transaction that requires a signature.
When human clicks Approve → their Hedera account signs the transaction.
The signature is on-chain.
Proof: this specific human approved this specific action at this exact time.
```

---

## API Endpoints

### Agent Management

```
POST   /api/agents
       Body: { name, owner, budget_usd }
       Creates: agent identity, HCS topic, HTS NFT
       Returns: { id, token, hcs_topic_id, nft_serial, hedera_proof }

GET    /api/agents
       Returns: all agents with budget + scope summary

GET    /api/agents/:id
       Returns: agent detail + budget + scopes + recent audit events

DELETE /api/agents/:id
       Burns HTS NFT on Hedera
       Sets revoked_at, blocks all future requests

POST   /api/agents/:id/freeze
       Immediately blocks all requests from this agent
       Emits AGENT_FROZEN to HCS

POST   /api/agents/:id/unfreeze
       Re-enables agent
       Emits AGENT_UNFROZEN to HCS
```

### Rules / Policy

```
GET    /api/agents/:id/rules
       Returns: all policy rules for this agent

POST   /api/agents/:id/rules
       Body: { method, path_pattern, action }
       action: "allow" | "require_approval" | "deny"
       Emits SCOPE_GRANTED to HCS

DELETE /api/agents/:id/rules/:ruleId
       Removes rule
       Emits SCOPE_REVOKED to HCS
```

### Approvals

```
GET    /api/approvals
       Returns: all pending approval requests across all agents

GET    /api/approvals/:requestId
       Returns: full details of pending action (what agent wants to do)

POST   /api/approvals/:requestId/approve
       Signs Hedera Scheduled Transaction
       Executes held agent action
       Emits HUMAN_APPROVED to HCS

POST   /api/approvals/:requestId/deny
       Cancels held agent action
       Emits HUMAN_DENIED to HCS
       Returns 403 to waiting agent
```

### Audit

```
GET    /api/audit
       Query params: agent_id, service, decision, from, to
       Source: Mirror Node API (not app DB)
       Returns: verified event history

GET    /api/audit/export
       Returns: CSV of all events (SOC2 ready)

GET    /api/events            (SSE stream)
       Real-time push of every new audit event to open browser tabs

GET    /api/events/stats
       Returns: { approved_today, blocked_today, pending, cost_today, active_agents }
```

### Proxy (The Fence)

```
ALL    /proxy/:service/*
       e.g. /proxy/gmail/v1/messages
            /proxy/openai/v1/chat/completions
            /proxy/stripe/v1/charges

       Authorization: Bearer fp_live_xxxxx

       Runs:
         1. Identity check
         2. Policy check (allow / require_approval / deny)
         3. Budget check
         4. Credential broker → real credentials
         5. Forward to provider
         6. Log to HCS
         7. Return response

       Headers returned:
         X-Fencepost-Decision: approved | denied | pending
         X-Fencepost-Proof:    hashscan.io/tx/...
```

---

## Database Schema

### App Database (SQLite / PostgreSQL)

```sql
-- Core agent identity
agents (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  owner         TEXT NOT NULL,
  token         TEXT UNIQUE NOT NULL,    -- fp_live_xxxxx
  hcs_topic_id  TEXT,                   -- Hedera audit topic
  nft_serial    INTEGER,                -- Hedera identity NFT
  status        TEXT DEFAULT 'active',  -- active | frozen | revoked
  created_at    INTEGER,
  revoked_at    INTEGER
)

-- Budget per agent
agent_budgets (
  agent_id      TEXT PRIMARY KEY,
  limit_usd     REAL DEFAULT 10.0,
  spent_usd     REAL DEFAULT 0.0,
  reset_at      INTEGER
)

-- Policy rules per agent
agent_rules (
  id            TEXT PRIMARY KEY,
  agent_id      TEXT NOT NULL,
  method        TEXT,                   -- GET | POST | DELETE | * (any)
  path_pattern  TEXT,                   -- /gmail/* | /gmail/*/send
  action        TEXT NOT NULL,          -- allow | require_approval | deny
  created_at    INTEGER
)

-- Encrypted provider credentials
agent_vault (
  agent_id      TEXT NOT NULL,
  service       TEXT NOT NULL,          -- gmail | openai | stripe
  encrypted_key TEXT NOT NULL,          -- AES-256-GCM, keyed per agent
  PRIMARY KEY (agent_id, service)
)

-- Pending human approvals
pending_approvals (
  id            TEXT PRIMARY KEY,
  agent_id      TEXT NOT NULL,
  service       TEXT NOT NULL,
  method        TEXT NOT NULL,
  endpoint      TEXT NOT NULL,
  body_preview  TEXT,                   -- what the agent wants to send
  status        TEXT DEFAULT 'pending', -- pending | approved | denied | expired
  created_at    INTEGER,
  resolved_at   INTEGER,
  resolved_by   TEXT                    -- human's identifier
)

-- Local audit cache (source of truth is Hedera)
audit_events (
  id            TEXT PRIMARY KEY,
  agent_id      TEXT NOT NULL,
  service       TEXT NOT NULL,
  endpoint      TEXT NOT NULL,
  method        TEXT NOT NULL,
  decision      TEXT NOT NULL,          -- approved | blocked | pending
  reason        TEXT,                   -- scope_denied | budget_exceeded | rule_denied
  cost_usd      REAL DEFAULT 0,
  hcs_tx_id     TEXT,                   -- Hedera transaction ID
  created_at    INTEGER
)

-- Hedera system config
hedera_config (
  key           TEXT PRIMARY KEY,
  value         TEXT NOT NULL
)
```

---

## Frontend — Dashboard UI

### Layout

```
┌─────────────────────────────────────────────────────────────────┐
│  Fencepost              ● Every action proven on Hedera         │
├──────────┬──────────┬──────────┬──────────┬────────────────────┤
│ Active   │ Approved │ Blocked  │ Pending  │ Cost (24h)         │
│ Agents   │  (24h)   │  (24h)   │ Approvals│                    │
│    4     │   127    │    3     │    2     │  $1.24             │
├──────────┴──────────┴──────────┴──────────┴────────────────────┤
│                                                                 │
│  PENDING APPROVALS (2)  ← shows only when approvals exist      │
│  ┌────────────────────────────────────────────────────────┐    │
│  │ email-assistant wants to SEND EMAIL                    │    │
│  │ To: client@company.com · Subject: Q2 Invoice           │    │
│  │ Body preview: "Hi, please find attached..."            │    │
│  │                              [Deny]  [Approve]         │    │
│  └────────────────────────────────────────────────────────┘    │
│                                                                 │
├──────────────────────┬──────────────────────────────────────── │
│ AGENTS               │ LIVE AUDIT LOG                          │
│                      │                                         │
│ email-assistant      │ Time  │ Agent  │ Action  │ Decision     │
│ acme · 3 rules       │ 9:14  │ email  │ Gmail   │ approved     │
│ [Active][$2/$10]     │       │        │ read    │ HashScan ↗   │
│ [NFT #1]             │ 9:14  │ email  │ Gmail   │ pending      │
│                      │       │        │ send    │ [waiting]    │
│ shopping-bot         │ 9:13  │ shop   │ Stripe  │ blocked      │
│ acme · 2 rules       │       │        │ charge  │ budget limit │
│ [Active][$89/$100]   │                                         │
│ [NFT #2]             │                                         │
│                      │                                         │
│ [+ New Agent]        │                                         │
└──────────────────────┴─────────────────────────────────────────┘
```

### Screens

**1. Dashboard (home)**
- Stats bar: Active Agents, Approved, Blocked, Pending, Cost
- Pending approvals panel (highlighted, shown when > 0)
- Agent sidebar with budget bars and NFT badges
- Live audit table with real-time SSE updates

**2. Register Agent modal**
- 3 fields: Agent Name, Owner, Monthly Budget
- Click Create → agent gets HCS topic + NFT on Hedera
- Result modal: token + endpoint + one-line integration example
- No API key asked. Ever.

**3. Agent Detail (click agent name)**
- Full audit history for this agent (from Mirror Node)
- Rules list with Add/Remove
- Budget bar with top-up option
- Freeze / Revoke buttons
- HashScan link to HCS topic (full on-chain history)

**4. Approval Modal (click pending row)**
- Full details of what the agent wants to do
- Complete request body preview
- Approve button → signs Hedera Scheduled Transaction → action executes
- Deny button → blocked, agent gets 403, logged to Hedera

**5. Rules Configuration (per agent)**
```
Method   Path Pattern              Action
GET      /gmail/*                  Auto-allow
POST     /gmail/*/messages/send    Require approval
DELETE   /gmail/*                  Require approval
POST     /checkout  amount > $100  Deny always
[+ Add Rule]
```

---

## Hedera Services Summary

| Service | Where Used | What It Proves |
|---|---|---|
| HCS per-agent topic | Every approve / block / pending | Tamper-proof action log |
| HCS scope events | Every rule grant / revoke | Permission history cannot be backdated |
| Mirror Node queries | Dashboard audit views | Verified historical data |
| HTS Identity NFT | Agent creation / revocation | Cryptographic lifecycle proof |
| Scheduled Transactions | Human approval flow | Approval is on-chain signature, not a DB flag |

---

## Hedera as Trust Layer — Core Principle

Hedera is not a database. Fencepost uses it for three focused purposes:

**1. Ordering + Timestamps (HCS)**
Every security event gets a consensus timestamp determined by 39 global institutions. Nobody — including Fencepost — can alter it. When a SOC2 auditor asks "was this access approved?" the answer is on HashScan, not in our database.

**2. Identity Lifecycle (HTS NFT)**
An agent's existence is proven by its NFT, not a database row. A database row can be deleted. An NFT burn is cryptographic and permanent.

**3. Human Approval Proof (Scheduled Transactions)**
A database flag that says "human approved" can be set by anyone with DB access. A Hedera Scheduled Transaction signature is cryptographic proof of which specific account signed, at what exact time.

**Secrets stay off-chain.** Hedera does not store credentials. Fencepost's vault holds encrypted secrets. Hedera holds proof that events happened.

---

## Provider Integration

Each external service gets an adapter:

```
Adapter responsibilities:
  1. Translate Fencepost action → provider-specific request
  2. Retrieve credentials from vault
  3. Execute real API call
  4. Capture response metadata (cost, status, tokens used)
  5. Emit audit event to HCS
  6. Return normalized response to agent

Supported adapters (MVP):
  - gmail      → Google OAuth + Gmail REST API
  - openai     → OpenAI API key + chat/completions
  - anthropic  → Anthropic API key + messages
  - stripe     → Stripe secret key + charges/payments
  - slack      → Slack Bot token + messages

Adding a new provider = one new adapter file. Same policy engine applies.
```

---

## Business Model

**No API key friction.** Fencepost holds provider credentials. Users pay for the control layer.

| Tier | Price | What You Get |
|---|---|---|
| Starter | $29/month | Up to 5 agents, 10k actions/month |
| Growth | $99/month | Up to 25 agents, 100k actions/month |
| Enterprise | $500/month | Unlimited agents, SOC2 audit export, compliance dashboard |

Revenue comes from:
- Per-agent identity management and audit storage
- Compliance reporting from Mirror Node data
- Human approval workflow for regulated industries (finance, healthcare, legal)

---

## Judging Alignment

| Criterion | Fencepost |
|---|---|
| **Innovation** | First identity + access control layer for AI agents. No API key needed by users. Hedera as proof layer, not just storage. |
| **Feasibility** | All components proven: Express proxy, HCS messaging, HTS NFT, Mirror Node queries. Running on testnet. |
| **Execution** | Live proxy + dashboard + real pending approvals + HashScan links on every event |
| **Integration** | HCS (per-agent topics) + HTS (NFT identity) + Scheduled Transactions (human approval) + Mirror Nodes (audit queries) |
| **Validation** | Real use cases: Gmail, shopping, Stripe. Real problems: deleted emails, runaway spend, zero audit trail. |
| **Hedera Usage** | Every agent = HCS topic + HTS NFT. Every action = HCS message. Approval = Scheduled Transaction. High tx volume. |

---

## The Pitch

Every company building with AI agents is making the same mistake: one key, full access, no record. Not because they're careless — because the infrastructure to do it right didn't exist.

Fencepost is that infrastructure. One line of code. An agent points at Fencepost instead of directly at Gmail or OpenAI. Fencepost checks identity, applies your rules, asks you before irreversible actions, and writes every decision to Hedera.

The agent never holds a real credential. Every action is controlled. And every decision — approved, blocked, or waiting for your approval — is a permanent record on Hedera that no one can edit.

Click the HashScan link. It's there. It always will be.

---

## Does the Current Application Match the Idea?

### Idea Statement Breakdown vs Current Code

---

**"Every bot ends up sharing the same credentials, full access, no audit trail."**

Current application: **Fully addressed.**
- Each agent gets its own encrypted vault entry — no shared credentials
- Each agent has its own `fp_live_xxx` token — scoped, revocable, independent
- Every call is logged to `audit_events` + Hedera HCS with agent ID and timestamp
- Real calls tested: OpenAI through the fence returned `hcs_tx_id: 0.0.8595999@...` — proof on testnet

---

**"Fencepost unbundles access by giving each agent scoped permissions."**

Current application: **Partially addressed.**
- `agent_scopes` table exists — service-level scoping works (agent can be allowed/blocked per service)
- Real demo: agent blocked from Anthropic (`scope_denied`) while allowed on OpenAI ✓
- **Gap:** Scopes are binary per-service only. Granularity like "read-only GET" vs "write POST" is not yet in the schema. `agent_rules` table with `method + path_pattern + action` is needed.

---

**"Automatic credential rotation."**

Current application: **Not yet built.**
- Vault stores encrypted key per agent per service ✓
- Encryption key is per-agent (AES-256-GCM keyed by agent ID) ✓
- Rotation logic (update vault row, invalidate old key) is not implemented
- Agent would be unaffected during rotation (it only holds `fp_live_xxx`) — architecture supports it, code does not yet

---

**"Teams can see what each bot can access, what it has accessed, and when."**

Current application: **Fully addressed.**
- Dashboard sidebar shows every agent with its scopes and budget ✓
- Live audit table shows every call: agent name, service, endpoint, decision, cost, timestamp ✓
- Each row has a HashScan link — on-chain proof of when it happened ✓
- Click any agent → filters audit table to that agent's history only ✓
- Real-time: SSE stream pushes new rows to browser without refresh ✓

---

**"A Gmail drafting bot can have read-only access, while a payments workflow can get time-limited Stripe access."**

Current application: **Not yet built.**
- Read-only vs write scoping requires `agent_rules` table — missing from schema
- Time-limited access requires `expires_at` on a scope — missing from schema
- Gmail and Stripe adapters are not yet in the proxy — only OpenAI and Anthropic exist
- The architecture supports this (HTTP proxy is provider-agnostic) — adapters need to be added

---

**"If one agent behaves unexpectedly, it can be frozen instantly without affecting the rest of the stack."**

Current application: **Half addressed.**
- Agent isolation is correct — each agent has its own token and vault entry — freezing one cannot affect others by design ✓
- Permanent revoke (`DELETE /api/agents/:id`) burns the NFT on Hedera ✓
- **Gap:** Temporary freeze (`POST /api/agents/:id/freeze`) does not exist — only permanent revoke. If an agent misbehaves you currently have to delete it entirely, not pause and investigate.

---

### Alignment Summary

| Idea Component | Current Code | Status |
|---|---|---|
| Each agent gets its own credentials | `agent_vault` per agent, per-agent token | Built |
| No shared keys | Vault encrypted per agent ID, agent never sees real key | Built |
| Full audit trail | `audit_events` + HCS per-agent topic + HashScan links | Built |
| Scoped permissions per agent | `agent_scopes` service-level check | Partial — service level only |
| Granular read-only vs write | `agent_rules` with method + path pattern | Missing |
| Automatic credential rotation | Vault architecture supports it | Missing — logic not written |
| Dashboard: what can access | Agent detail shows scopes | Built |
| Dashboard: what has accessed | Live audit table with SSE | Built |
| Dashboard: when it accessed | Timestamp + HCS proof on every row | Built |
| Time-limited access (TTL) | `expires_at` on scope | Missing |
| Instant freeze (not permanent) | Only permanent revoke exists | Missing |
| Gmail, Stripe adapters | Only OpenAI + Anthropic | Missing |

### Verdict

The **foundation matches the idea exactly** — isolated credentials, per-agent tokens, full audit trail on Hedera, real-time dashboard. A real OpenAI call went through the fence and was logged to Hedera testnet in this session.

The **three gaps** to close before the idea is fully implemented:
1. `agent_rules` table — granular scoping (read-only vs write, path patterns)
2. Freeze endpoint — temporary suspension without permanent revoke
3. TTL on scopes — time-limited access (expires_at per rule)
