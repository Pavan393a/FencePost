# Fencepost

Fencepost is the identity and access control layer for AI agents. It sits between an agent and the real services it uses, so each agent can have scoped permissions, automatic credential rotation, human approval for risky actions, and a permanent audit trail on Hedera.

## Why This Exists

Most agent stacks start with one shared API key and grow from there. That makes access hard to control, hard to audit, and hard to revoke safely.

Fencepost solves that by giving each agent its own identity, policy boundary, and proof trail. The goal is to let teams ship agents without handing every bot full access to every service.

## How It Works

1. A user registers an agent in the dashboard.
2. Fencepost issues a scoped token for that agent.
3. The agent sends requests to Fencepost instead of directly to Gmail, Slack, Stripe, or other services.
4. Fencepost checks identity, scope, budget, and approval rules.
5. If the action is allowed, Fencepost forwards the request using the real provider credential stored in the vault.
6. Every important decision is recorded on Hedera for auditability.

## High-Level Architecture

```text
Agent
  -> Fencepost HTTP layer
    -> Identity check
    -> Scope / policy check
    -> Budget check
    -> Approval gate when needed
    -> Credential vault + forwarder
    -> Hedera audit trail
    -> External service
```

### Main Layers

- `src/server.ts` is the entry point that wires the app together.
- `src/proxy/` contains the request checks and forwarding path.
- `src/api/` contains the agent, approval, event, and audit endpoints.
- `src/hedera/` contains the Hedera client logic for topics and NFTs.
- `src/db/` contains the SQLite schema and persistence layer.
- `src/crypto/` contains secret encryption and decryption.
- `src/dashboard/` contains the UI shown to the user.

## Repo Navigation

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

## Notes

- Keep `.env` and local database files out of Git.
- The `.agents/` and `.windsurf/` folders are part of the project workflow and should usually stay tracked.
- If you want to trace a request end to end, start at `src/server.ts` and follow the proxy chain.
