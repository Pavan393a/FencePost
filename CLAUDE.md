# Fencepost

Fencepost is the identity and access control layer for AI agents. It sits between every agent and the real-world services it uses, giving each agent scoped permissions, automatic credential rotation, and an audit trail from one dashboard. Users never provide API keys; they register an agent, get a scoped token, and point the agent at Fencepost. Every allow, deny, approval, and revocation is recorded permanently on Hedera.

## Quick Start

```bash
cp .env.example .env          # fill in HEDERA_ACCOUNT_ID, HEDERA_PRIVATE_KEY, VAULT_ENCRYPTION_SECRET
npm install
npm run dev                   # starts on :3000
open http://localhost:3000    # dashboard
```

## Architecture

```
Agent SDK (base_url = localhost:3000/anthropic)
  │
  ▼
src/server.ts           ← Express app, wires all atoms
  │
  ├── src/proxy/
  │     identity.ts     ← CHECK 1: token → agent record (SQLite, ~0.1ms)
  │     scope.ts        ← CHECK 2: agent + service allowed? (SQLite, ~0.1ms)
  │     budget.ts       ← CHECK 3: spent < limit? (SQLite, ~0.1ms)
  │     forward.ts      ← vault decrypt → forward → log HCS → return
  │
  ├── src/hedera/
  │     client.ts       ← singleton Hedera Client
  │     hcs.ts          ← create topic, submit message (audit log)
  │     hts.ts          ← NFT collection, mint/burn agent identity
  │
  ├── src/db/
  │     client.ts       ← better-sqlite3 connection (synchronous)
  │     schema.ts       ← CREATE TABLE + initSchema()
  │
  ├── src/crypto/
  │     vault.ts        ← AES-256-GCM encrypt/decrypt (Node stdlib)
  │
  ├── src/api/
  │     agents.ts       ← REST: register, list, vault, scopes, revoke
  │     audit.ts        ← saveAuditEvent() + broadcastEvent() (SSE hub)
  │     events.ts       ← GET /api/events (SSE) + GET /api/events/stats
  │
  └── src/dashboard/
        index.html      ← single-page UI
        style.css       ← vanilla CSS
        app.js          ← fetch + SSE + DOM (no framework)
```

## Data Rule

SQLite = read cache (fast runtime checks)
Hedera = source of truth (permanent proof)

Every scope grant → HCS message  
Every approve/block → HCS message  
Every agent registered → HCS topic + HTS NFT  
Every agent revoked → HTS NFT burned

## Key Files

- `src/proxy/forward.ts` — hot path: vault lookup → forward → HCS log
- `src/hedera/hcs.ts`    — createAgentTopic + logAuditEvent
- `src/hedera/hts.ts`    — ensureNftCollection + mintAgentNft + burnAgentNft
- `src/api/audit.ts`     — saveAuditEvent + broadcastEvent (SSE)
- `src/db/schema.ts`     — all table definitions

## Hedera Services

| Service | Where Used | File |
|---|---|---|
| HCS — per-agent audit topic | Every approve/block event | `hedera/hcs.ts` |
| HCS — scope grant log | Every permission grant | `api/agents.ts` |
| HTS — FPA NFT collection | Agent identity on-chain | `hedera/hts.ts` |
| HTS — NFT mint | Agent registration | `hedera/hts.ts` |
| HTS — NFT burn | Agent revocation | `hedera/hts.ts` |

## Commands

```bash
npm run dev    # tsx watch src/server.ts
npm start      # tsx src/server.ts
npx tsc --noEmit  # type check only
```
