
# Fencepost

Fencepost is the identity and access control layer for AI agents. It sits between an agent and the real services it uses, so each agent can have scoped permissions, automatic credential rotation, human approval for risky actions, and a permanent audit trail on Hedera.

## What Problem It Solves

Most agent systems begin with one shared API key and expand from there. That is simple at first, but it creates three predictable failures:

1. Access is too broad.
2. Approval and revocation are difficult.
3. Auditing is incomplete or easy to tamper with.

Fencepost fixes that by putting a control layer in front of every agent action. The agent keeps a small scoped token, the real service credentials stay in a vault, and every important decision is recorded on Hedera.

## Core Idea

Fencepost is built around one principle: the agent should never talk directly to the real service.

Instead, every request flows through a narrow control boundary that answers four questions:

1. Who is this agent?
2. Is this action allowed?
3. Does this action need approval?
4. Can we prove what happened later?

That gives you least-privilege access, safe delegation, and a durable proof trail.

## End-To-End Flow

1. A user registers an agent in the dashboard.
2. Fencepost creates the agent identity and scoped token.
3. The agent sends requests to Fencepost instead of directly to Gmail, Slack, Stripe, or another provider.
4. Fencepost checks identity, scope, budget, and approval rules.
5. If the request is allowed, Fencepost uses the stored provider credential to forward the call.
6. If the request needs human review, the user can approve or deny it from the dashboard.
7. Every meaningful event is written to Hedera so the action history is permanent and verifiable.

## High-Level Architecture

```mermaid
flowchart LR
  A[Agent] --> B[Fencepost HTTP Layer]
  B --> C[Identity Check]
  C --> D[Scope and Policy Check]
  D --> E[Budget Check]
  E --> F{Approval Required?}
  F -- No --> G[Credential Vault]
  F -- Yes --> H[Dashboard Approval]
  H -- Approve --> G
  H -- Deny --> I[Denied Response]
  G --> J[Forward to Provider]
  J --> K[External Service]
  B --> L[Hedera Audit Trail]
  H --> L
  J --> L
  I --> L
```

## Data Flow

```mermaid
sequenceDiagram
  participant User
  participant Dashboard
  participant Agent
  participant Fencepost
  participant Vault
  participant Provider
  participant Hedera

  User->>Dashboard: Register agent
  Dashboard->>Fencepost: Create agent, token, scopes
  Fencepost->>Hedera: Create audit topic and identity proof
  Dashboard-->>User: Return scoped token

  Agent->>Fencepost: Send action request
  Fencepost->>Fencepost: Check identity, scope, budget
  alt Requires approval
    Fencepost->>Dashboard: Emit pending approval
    User->>Dashboard: Approve or deny
    alt Approved
      Dashboard->>Fencepost: Approve request
      Fencepost->>Vault: Load provider secret
      Vault-->>Fencepost: Decrypted credential
      Fencepost->>Provider: Forward request
      Provider-->>Fencepost: Response
      Fencepost->>Hedera: Write approval and action proof
      Fencepost-->>Agent: Return success
    else Denied
      Dashboard->>Fencepost: Deny request
      Fencepost->>Hedera: Write denial proof
      Fencepost-->>Agent: Return denied response
    end
  else Auto-approved
    Fencepost->>Vault: Load provider secret
    Vault-->>Fencepost: Decrypted credential
    Fencepost->>Provider: Forward request
    Provider-->>Fencepost: Response
    Fencepost->>Hedera: Write allow proof
    Fencepost-->>Agent: Return success
  end
```

## Main Layers

- `src/server.ts` is the entry point that wires the app together.
- `src/proxy/` contains the request checks and forwarding path.
- `src/api/` contains the agent, approval, event, and audit endpoints.
- `src/hedera/` contains the Hedera client logic for topics and NFTs.
- `src/db/` contains the SQLite schema and persistence layer.
- `src/crypto/` contains secret encryption and decryption.
- `src/dashboard/` contains the UI shown to the user.

## How To Navigate The Code

If you want to understand the project quickly, read in this order:

1. [CLAUDE.md](CLAUDE.md) for the short project summary and architecture notes.
2. [HACKATHON-PRD.md](HACKATHON-PRD.md) for the full product description and submission intent.
3. [src/server.ts](src/server.ts) for the main runtime flow.
4. [src/proxy/forward.ts](src/proxy/forward.ts) for the hot path that checks and forwards requests.
5. [src/api/agents.ts](src/api/agents.ts) and [src/api/approvals.ts](src/api/approvals.ts) for agent setup and human approval flows.
6. [src/hedera/hcs.ts](src/hedera/hcs.ts) and [src/hedera/hts.ts](src/hedera/hts.ts) for the on-chain proof layer.
7. [src/dashboard/index.html](src/dashboard/index.html) and [src/dashboard/app.js](src/dashboard/app.js) for the UI.

## Project Layout

- `demo/` contains the example agent demos.
- `docs/` contains supporting documentation.
- `packages/` contains reusable package code.
- `src/` contains the main application code.
- `.agents/` and `.windsurf/` contain agent and editor instructions.
- `.claude/` contains Claude-specific supporting files and reports.

## Quick Start

```bash
cp .env.example .env
npm install
npm run dev
open http://localhost:3000
```

## Working Notes

- Keep `.env` and local database files out of Git.
- The `.agents/` and `.windsurf/` folders are part of the project workflow and should usually stay tracked.
- If you want to trace a request end to end, start at `src/server.ts` and follow the proxy chain.

## Further Reading

- [docs/PRODUCT-MARKET-FIT.md](docs/PRODUCT-MARKET-FIT.md) — product-market-fit strategy: ICP, the wedge use case, competitive landscape, positioning, pricing, and a roadmap to PMF mapped to concrete code changes.
- [docs/PRODUCT-SHAPING.md](docs/PRODUCT-SHAPING.md) — research-driven product-shaping process: how Wispr Flow and Perplexity made specific feature decisions, the repeatable method, and how to apply it to Fencepost (interrupt design, magic moment, sequenced roadmap).
- [docs/IS-IT-WORTH-BETTING-ON.md](docs/IS-IT-WORTH-BETTING-ON.md) — idea validation: a bet-worthiness scorecard, the billion-dollar lens, a low-friction evidence/social-listening playbook, defensibility vs native (Anthropic/OpenAI/MCP) permissions, and the foundation-stays-form-evolves playbook.
- [docs/research/](docs/research/) — ready-to-fill research tools: a [social-listening tracker](docs/research/social-listening-tracker.csv) + [weekly rollup](docs/research/weekly-rollup-template.csv) (CSV) and a [usage guide](docs/research/SOCIAL-LISTENING-GUIDE.md) for turning Reddit/HN/Quora pain into a demand dataset.
- [docs/BLIND-SPOTS-AND-WHO-NEEDS-THIS.md](docs/BLIND-SPOTS-AND-WHO-NEEDS-THIS.md) — brutal critique of the "HTTP-interceptor + Hedera proof" framing: its blind spots, the four distinct customer segments hidden under one mechanism, the recommended niche, and how to shape the product/dashboard around the buyer's daily job.
- [docs/SEGMENT-B-DASHBOARD-SPEC.md](docs/SEGMENT-B-DASHBOARD-SPEC.md) — concrete dashboard spec for the recommended wedge (startup eng teams): information hierarchy, wireframes, a [rendered mockup](docs/mockups/segment-b-dashboard.html), mapping to existing code, and a one-pager that uses only verified claims.
- [docs/research/SOURCE-VERIFICATION.md](docs/research/SOURCE-VERIFICATION.md) — verification log for the model-cited stats/incidents (verified / unverified / conflated), so only real claims reach a deck or landing page.
