-- Fencepost Database Schema

-- Registered agents (each gets an HTS NFT + HCS audit topic)
CREATE TABLE agents (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name                TEXT NOT NULL,
  owner_id            TEXT NOT NULL,          -- team / org identifier
  token               TEXT NOT NULL UNIQUE,   -- fp_live_agent_xxx (scoped token)
  hcs_audit_topic_id  TEXT,                   -- Hedera HCS topic ID (0.0.xxx)
  hts_nft_serial      BIGINT,                 -- HTS identity NFT serial number
  created_at          TIMESTAMPTZ DEFAULT NOW(),
  revoked_at          TIMESTAMPTZ             -- NULL = active
);

-- Per-agent service permissions (what can this agent call?)
CREATE TABLE agent_scopes (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id         UUID REFERENCES agents(id) ON DELETE CASCADE,
  service          TEXT NOT NULL,             -- e.g. "anthropic", "openai", "stripe"
  endpoint_pattern TEXT,                      -- e.g. "/v1/messages", NULL = all
  method           TEXT,                      -- e.g. "POST", NULL = all
  granted_at       TIMESTAMPTZ DEFAULT NOW(),
  granted_by       TEXT NOT NULL,             -- who granted this
  hcs_grant_tx_id  TEXT                       -- HCS transaction ID proving this grant
);

-- Per-agent monthly budget
CREATE TABLE agent_budgets (
  agent_id              UUID PRIMARY KEY REFERENCES agents(id) ON DELETE CASCADE,
  budget_limit_usd      NUMERIC(10,4) NOT NULL DEFAULT 10.00,
  spent_usd_this_month  NUMERIC(10,4) NOT NULL DEFAULT 0,
  reset_at              TIMESTAMPTZ,          -- next monthly reset
  fpc_token_balance     BIGINT DEFAULT 1000   -- Fencepost Credits on HTS
);

-- Encrypted real API keys (agent never sees these)
CREATE TABLE agent_vault (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id      UUID REFERENCES agents(id) ON DELETE CASCADE,
  service       TEXT NOT NULL,
  decrypted_key TEXT NOT NULL,               -- TODO: encrypt at rest with AES-256
  UNIQUE(agent_id, service)
);

-- Local audit log (mirrors HCS — for fast dashboard queries)
CREATE TABLE audit_log (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id    UUID REFERENCES agents(id),
  service     TEXT NOT NULL,
  endpoint    TEXT NOT NULL,
  decision    TEXT NOT NULL CHECK (decision IN ('approved', 'blocked')),
  reason      TEXT,
  cost_usd    NUMERIC(10,6) DEFAULT 0,
  hcs_tx_id   TEXT,                          -- Hedera transaction ID → HashScan proof
  ts          TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX ON audit_log(agent_id, ts DESC);
