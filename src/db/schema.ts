/**
 * DATABASE SCHEMA
 * Atom: SQLite is a file. Every table is a typed structure over that file.
 * Synchronous reads via better-sqlite3 → no async/await in middleware hot path.
 *
 * DESIGN RULE: SQLite is the READ cache. Hedera is the WRITE proof.
 * Every mutation that matters goes to Hedera first, then SQLite.
 */
import { db } from "./client";

export function initSchema() {
  db.exec(`
    -- Every registered AI agent.
    -- Hedera proof: hcs_topic_id (per-agent audit log), nft_serial (identity NFT)
    CREATE TABLE IF NOT EXISTS agents (
      id            TEXT PRIMARY KEY,
      name          TEXT NOT NULL,
      owner         TEXT NOT NULL,
      token         TEXT NOT NULL UNIQUE,       -- fp_live_xxx (what the agent holds)
      hcs_topic_id  TEXT,                       -- Hedera HCS topic: 0.0.xxxxx
      nft_serial    INTEGER,                    -- HTS identity NFT serial number
      status        TEXT NOT NULL DEFAULT 'active', -- active | frozen | revoked
      created_at    INTEGER NOT NULL DEFAULT (unixepoch()),
      revoked_at    INTEGER                     -- NULL = active
    );

    -- What each agent is allowed to call.
    -- hcs_grant_tx = Hedera tx ID proving this grant — cannot be backdated.
    CREATE TABLE IF NOT EXISTS agent_scopes (
      id            TEXT PRIMARY KEY,
      agent_id      TEXT NOT NULL REFERENCES agents(id),
      service       TEXT NOT NULL,              -- "anthropic" | "openai"
      granted_by    TEXT NOT NULL,
      granted_at    INTEGER NOT NULL DEFAULT (unixepoch()),
      hcs_grant_tx  TEXT                        -- Hedera proof of this grant
    );

    -- Monthly spend budget per agent.
    CREATE TABLE IF NOT EXISTS agent_budgets (
      agent_id        TEXT PRIMARY KEY REFERENCES agents(id),
      limit_usd       REAL NOT NULL DEFAULT 10.0,
      spent_usd       REAL NOT NULL DEFAULT 0.0,
      fpc_balance     INTEGER NOT NULL DEFAULT 1000,  -- on-chain FPC token balance
      reset_at        INTEGER                         -- next monthly reset (unix)
    );

    -- Encrypted real API keys. Agent never sees these.
    CREATE TABLE IF NOT EXISTS agent_vault (
      agent_id      TEXT NOT NULL REFERENCES agents(id),
      service       TEXT NOT NULL,
      encrypted_key TEXT NOT NULL,              -- AES-256-GCM encrypted
      PRIMARY KEY (agent_id, service)
    );

    -- Local audit event cache (mirrors Hedera HCS for fast dashboard queries).
    -- hcs_tx_id is the HashScan proof link — click it to verify independently.
    CREATE TABLE IF NOT EXISTS audit_events (
      id          TEXT PRIMARY KEY,
      agent_id    TEXT NOT NULL REFERENCES agents(id),
      service     TEXT NOT NULL,
      endpoint    TEXT NOT NULL,
      method      TEXT NOT NULL,
      decision    TEXT NOT NULL CHECK (decision IN ('approved', 'blocked')),
      reason      TEXT,
      cost_usd    REAL NOT NULL DEFAULT 0,
      hcs_tx_id   TEXT,                         -- Hedera transaction ID
      created_at  INTEGER NOT NULL DEFAULT (unixepoch())
    );

    CREATE INDEX IF NOT EXISTS idx_audit_agent_time
      ON audit_events(agent_id, created_at DESC);

    CREATE INDEX IF NOT EXISTS idx_audit_time
      ON audit_events(created_at DESC);

    -- Action rules per agent: method + path pattern → allow | require_approval | deny
    -- More specific rules take priority. Default (no match) = allow.
    CREATE TABLE IF NOT EXISTS agent_rules (
      id            TEXT PRIMARY KEY,
      agent_id      TEXT NOT NULL REFERENCES agents(id),
      method        TEXT NOT NULL DEFAULT '*',       -- GET | POST | DELETE | *
      path_pattern  TEXT NOT NULL DEFAULT '*',       -- /*/send | /*/charge* | *
      action        TEXT NOT NULL,                   -- allow | require_approval | deny
      priority      INTEGER NOT NULL DEFAULT 0,      -- higher = checked first
      created_at    INTEGER NOT NULL DEFAULT (unixepoch())
    );

    -- Requests held for human approval.
    -- schedule_id = Hedera Scheduled Transaction ID (proof of approval request on-chain)
    CREATE TABLE IF NOT EXISTS pending_approvals (
      id            TEXT PRIMARY KEY,
      agent_id      TEXT NOT NULL REFERENCES agents(id),
      service       TEXT NOT NULL,
      method        TEXT NOT NULL,
      endpoint      TEXT NOT NULL,
      body_preview  TEXT,                            -- first 500 chars of request body
      status        TEXT NOT NULL DEFAULT 'pending', -- pending | approved | denied
      schedule_id   TEXT,                            -- Hedera Schedule: 0.0.xxxxx
      hcs_tx_id     TEXT,                            -- HCS approval event tx ID
      created_at    INTEGER NOT NULL DEFAULT (unixepoch()),
      resolved_at   INTEGER
    );

    CREATE INDEX IF NOT EXISTS idx_pending_agent
      ON pending_approvals(agent_id, status);

    -- Global Hedera config (NFT collection token ID, FPC token ID)
    CREATE TABLE IF NOT EXISTS hedera_config (
      key   TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    -- Registered upstream services that agents can proxy through.
    -- Fencepost replaces the agent's base URL with its own /proxy/:name route,
    -- applies the agent's stored vault credential, and forwards.
    CREATE TABLE IF NOT EXISTS proxy_services (
      name        TEXT PRIMARY KEY,
      target_url  TEXT NOT NULL,
      auth_header TEXT NOT NULL DEFAULT 'authorization',
      auth_prefix TEXT NOT NULL DEFAULT 'Bearer '
    );
  `);

  // Migrations — safe to run on existing databases (catches duplicate column errors)
  try { db.exec(`ALTER TABLE agents ADD COLUMN status TEXT NOT NULL DEFAULT 'active'`); } catch {}
  try { db.exec(`ALTER TABLE agents ADD COLUMN agent_type TEXT NOT NULL DEFAULT 'custom'`); } catch {}
  try { db.exec(`ALTER TABLE pending_approvals ADD COLUMN full_body TEXT`); } catch {}
  try { db.exec(`ALTER TABLE pending_approvals ADD COLUMN response_status INTEGER`); } catch {}
  try { db.exec(`ALTER TABLE pending_approvals ADD COLUMN response_body TEXT`); } catch {}

  // Seed well-known proxy services (INSERT OR IGNORE so re-runs are safe)
  const wellKnown = [
    { name: "gmail",     target_url: "https://gmail.googleapis.com",    auth_header: "authorization", auth_prefix: "Bearer " },
    { name: "gdrive",    target_url: "https://www.googleapis.com",       auth_header: "authorization", auth_prefix: "Bearer " },
    { name: "slack",     target_url: "https://slack.com",               auth_header: "authorization", auth_prefix: "Bearer " },
    { name: "stripe",    target_url: "https://api.stripe.com",          auth_header: "authorization", auth_prefix: "Bearer " },
    { name: "github",    target_url: "https://api.github.com",          auth_header: "authorization", auth_prefix: "Bearer " },
    { name: "sendgrid",  target_url: "https://api.sendgrid.com",        auth_header: "authorization", auth_prefix: "Bearer " },
    { name: "notion",    target_url: "https://api.notion.com",          auth_header: "authorization", auth_prefix: "Bearer " },
    { name: "linear",    target_url: "https://api.linear.app",          auth_header: "authorization", auth_prefix: "Bearer " },
  ];

  const seedSvc = db.prepare(`
    INSERT OR IGNORE INTO proxy_services (name, target_url, auth_header, auth_prefix)
    VALUES (?, ?, ?, ?)
  `);
  for (const s of wellKnown) {
    seedSvc.run(s.name, s.target_url, s.auth_header, s.auth_prefix);
  }
}
