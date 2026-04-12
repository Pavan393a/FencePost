/**
 * AGENT API
 * REST handlers for agent lifecycle management.
 *
 * POST /api/agents          — register new agent
 *   → creates HCS topic (audit log)
 *   → mints HTS NFT (identity)
 *   → inserts to SQLite
 *
 * GET  /api/agents          — list all agents with budget/scope summary
 * GET  /api/agents/:id      — agent detail (scopes, budget, recent audit events)
 * POST /api/agents/:id/vault — add/update a real API key for a service
 * POST /api/agents/:id/scopes — grant a service scope
 * DELETE /api/agents/:id   — revoke agent (burn NFT, set revoked_at)
 */
import { Router } from "express";
import { randomUUID } from "crypto";
import { db } from "../db/client";
import { createAgentTopic } from "../hedera/hcs";
import { ensureNftCollection, mintAgentNft, burnAgentNft } from "../hedera/hts";
import { encrypt } from "../crypto/vault";

export const agentsRouter = Router();

// ---------- REGISTER ----------
// ── Agent type configs — drives rules, services, budget visibility, snippets ──
const AGENT_TYPES: Record<string, {
  label:          string;
  emoji:          string;
  requiresBudget: boolean;
  services:       string[];               // proxy services to auto-scope
  rules:          Array<{ method: string; path_pattern: string; action: string; priority: number }>;
  envVars:        string[];               // shown in integration snippet
}> = {
  gmail: {
    label:          "Email Agent",
    emoji:          "📧",
    requiresBudget: false,
    services:       ["gmail"],
    rules: [
      { method: "POST",   path_pattern: "*/messages/send*", action: "require_approval", priority: 10 },
      { method: "DELETE", path_pattern: "*",                action: "require_approval", priority: 9  },
    ],
    envVars: ["GMAIL_BASE_URL"],
  },
  shopping: {
    label:          "Shopping Bot",
    emoji:          "🛒",
    requiresBudget: true,
    services:       ["stripe"],
    rules: [
      { method: "POST", path_pattern: "*/checkout*", action: "require_approval", priority: 10 },
      { method: "POST", path_pattern: "*/order*",    action: "require_approval", priority: 10 },
      { method: "POST", path_pattern: "*/purchase*", action: "require_approval", priority: 9  },
    ],
    envVars: ["STRIPE_BASE_URL"],
  },
  calendar: {
    label:          "Calendar Agent",
    emoji:          "📅",
    requiresBudget: false,
    services:       ["gcalendar"],
    rules: [
      { method: "POST",   path_pattern: "*/events*", action: "require_approval", priority: 10 },
      { method: "DELETE", path_pattern: "*/events*", action: "require_approval", priority: 9  },
      { method: "PATCH",  path_pattern: "*/events*", action: "require_approval", priority: 8  },
    ],
    envVars: ["GCALENDAR_BASE_URL"],
  },
  slack: {
    label:          "Slack Bot",
    emoji:          "💬",
    requiresBudget: false,
    services:       ["slack"],
    rules: [
      { method: "POST", path_pattern: "*/chat.postMessage", action: "require_approval", priority: 10 },
      { method: "POST", path_pattern: "*/channels.*",       action: "require_approval", priority: 9  },
    ],
    envVars: ["SLACK_BASE_URL"],
  },
  payment: {
    label:          "Payment Agent",
    emoji:          "💳",
    requiresBudget: true,
    services:       ["stripe"],
    rules: [
      { method: "POST",   path_pattern: "*/charges*",  action: "require_approval", priority: 10 },
      { method: "POST",   path_pattern: "*/payment*",  action: "require_approval", priority: 10 },
      { method: "DELETE", path_pattern: "*",           action: "require_approval", priority: 9  },
    ],
    envVars: ["STRIPE_BASE_URL"],
  },
  custom: {
    label:          "Custom Agent",
    emoji:          "🔧",
    requiresBudget: true,
    services:       [],
    rules: [
      { method: "DELETE", path_pattern: "*",          action: "require_approval", priority: 10 },
      { method: "POST",   path_pattern: "*/send*",    action: "require_approval", priority: 9  },
      { method: "POST",   path_pattern: "*/charge*",  action: "require_approval", priority: 9  },
      { method: "POST",   path_pattern: "*/payment*", action: "require_approval", priority: 9  },
    ],
    envVars: [],
  },
};

agentsRouter.post("/", async (req, res) => {
  const { name, owner, budget_usd, agent_type = "custom" } = req.body as {
    name: string;
    owner: string;
    budget_usd?: number;
    agent_type?: string;
  };

  if (!name || !owner) {
    res.status(400).json({ error: "name and owner are required" });
    return;
  }

  const typeConfig = AGENT_TYPES[agent_type] ?? AGENT_TYPES.custom;

  const id = randomUUID();
  const token = `fp_live_${randomUUID().replace(/-/g, "")}`;

  // 1. Create HCS audit topic on Hedera
  let hcsTopicId: string | null = null;
  try {
    hcsTopicId = await createAgentTopic(id, name);
    console.log(`[HCS] Created audit topic ${hcsTopicId} for agent ${name}`);
  } catch (err) {
    console.warn("[HCS] Topic creation failed (non-fatal):", err);
  }

  // 2. Mint identity NFT on Hedera HTS
  let nftSerial: number | null = null;
  try {
    const tokenId = await ensureNftCollection();
    nftSerial = await mintAgentNft(tokenId, id, name, owner);
    console.log(`[HTS] Minted NFT serial ${nftSerial} for agent ${name}`);
  } catch (err) {
    console.warn("[HTS] NFT mint failed (non-fatal):", err);
  }

  // 3. Insert to SQLite
  db.prepare(`
    INSERT INTO agents (id, name, owner, token, hcs_topic_id, nft_serial, agent_type)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(id, name, owner, token, hcsTopicId, nftSerial, agent_type);

  // 4. Create budget row — use provided budget or 0 for non-payment agents
  const budgetLimit = typeConfig.requiresBudget ? (budget_usd ?? 10.0) : 0;
  db.prepare(`
    INSERT INTO agent_budgets (agent_id, limit_usd, spent_usd)
    VALUES (?, ?, 0)
  `).run(id, budgetLimit);

  // 5. Auto-seed vault from .env — no manual curl needed
  //    If ANTHROPIC_API_KEY or OPENAI_API_KEY are in .env, store them encrypted
  //    and grant scope automatically.
  const autoServices: Array<{ env: string; service: string }> = [
    { env: "ANTHROPIC_API_KEY", service: "anthropic" },
    { env: "OPENAI_API_KEY",    service: "openai"    },
  ];

  for (const { env, service } of autoServices) {
    const key = process.env[env];
    if (!key) continue;

    db.prepare(`
      INSERT INTO agent_vault (agent_id, service, encrypted_key)
      VALUES (?, ?, ?)
      ON CONFLICT (agent_id, service) DO UPDATE SET encrypted_key = excluded.encrypted_key
    `).run(id, service, encrypt(key, id));

    db.prepare(`
      INSERT INTO agent_scopes (id, agent_id, service, granted_by)
      VALUES (?, ?, ?, ?)
    `).run(randomUUID(), id, service, 'env');

    console.log(`[vault] Auto-seeded ${service} key from .env for agent ${name}`);
  }

  // 6. Seed type-specific rules — each agent type protects what matters for it
  for (const rule of typeConfig.rules) {
    db.prepare(`
      INSERT INTO agent_rules (id, agent_id, method, path_pattern, action, priority)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(randomUUID(), id, rule.method, rule.path_pattern, rule.action, rule.priority);
  }

  // 7. Auto-scope type-specific proxy services (if their keys are in .env)
  for (const service of typeConfig.services) {
    const envKey = process.env[`${service.toUpperCase()}_API_KEY`]
                ?? process.env[`${service.toUpperCase()}_TOKEN`];
    if (envKey) {
      db.prepare(`
        INSERT INTO agent_vault (agent_id, service, encrypted_key)
        VALUES (?, ?, ?)
        ON CONFLICT (agent_id, service) DO UPDATE SET encrypted_key = excluded.encrypted_key
      `).run(id, service, encrypt(envKey, id));
    }
    db.prepare(`
      INSERT INTO agent_scopes (id, agent_id, service, granted_by)
      VALUES (?, ?, ?, ?)
    `).run(randomUUID(), id, service, 'type_default');
  }

  const port    = process.env.PORT    ?? 3000;
  const network = process.env.HEDERA_NETWORK ?? "testnet";

  // Connection string — what the agent's config should look like
  // Show whichever LLM provider is configured; OpenAI takes priority if present
  const hasOpenAI   = !!process.env.OPENAI_API_KEY;
  const llmKeyVar   = hasOpenAI ? "OPENAI_API_KEY"   : "ANTHROPIC_API_KEY";
  const llmBaseVar  = hasOpenAI ? "OPENAI_BASE_URL"  : "ANTHROPIC_BASE_URL";
  const llmPath     = hasOpenAI ? "openai"           : "anthropic";
  const envSnippet  = `${llmKeyVar}=${token}\n${llmBaseVar}=http://localhost:${port}/${llmPath}`;

  res.status(201).json({
    id,
    name,
    owner,
    token,
    agent_type,
    type_label:  typeConfig.label,
    type_emoji:  typeConfig.emoji,
    hcs_topic_id: hcsTopicId,
    nft_serial: nftSerial,
    requires_budget: typeConfig.requiresBudget,
    auto_configured: {
      rules:    typeConfig.rules.map(r => `${r.method} ${r.path_pattern} → ${r.action}`),
      services: typeConfig.services,
    },
    proof: {
      audit_topic:  hcsTopicId ? `https://hashscan.io/${network}/topic/${hcsTopicId}` : null,
      identity_nft: nftSerial  ? `https://hashscan.io/${network}/token/fpa/${nftSerial}` : null,
    },
    env_snippet: envSnippet,
  });
});

// ---------- LIST ----------
agentsRouter.get("/", (_req, res) => {
  const agents = db.prepare(`
    SELECT a.*, b.limit_usd, b.spent_usd, b.fpc_balance,
           (SELECT COUNT(*) FROM agent_scopes WHERE agent_id = a.id) as scope_count
    FROM agents a
    LEFT JOIN agent_budgets b ON b.agent_id = a.id
    ORDER BY a.created_at DESC
  `).all();
  res.json(agents);
});

// ---------- DETAIL ----------
agentsRouter.get("/:id", (req, res) => {
  const agent = db.prepare("SELECT * FROM agents WHERE id = ?").get(req.params.id);
  if (!agent) { res.status(404).json({ error: "not_found" }); return; }

  const budget = db.prepare("SELECT * FROM agent_budgets WHERE agent_id = ?").get(req.params.id);
  const scopes = db.prepare("SELECT * FROM agent_scopes WHERE agent_id = ?").all(req.params.id);
  const recentEvents = db.prepare(
    "SELECT * FROM audit_events WHERE agent_id = ? ORDER BY created_at DESC LIMIT 50"
  ).all(req.params.id);

  res.json({ agent, budget, scopes, recent_events: recentEvents });
});

// ---------- VAULT STATUS ----------
// Returns ALL available services with connection state for this agent.
// Never returns the actual credential — only connected: true/false.
const OAUTH_PATHS: Record<string, string> = {
  gmail:     "/auth/google/connect",
  gdrive:    "/auth/google/connect",
  gcalendar: "/auth/google/connect",
};

agentsRouter.get("/:id/vault/status", (req, res) => {
  const agent = db.prepare("SELECT agent_type FROM agents WHERE id = ?")
    .get(req.params.id) as { agent_type: string } | undefined;
  if (!agent) { res.status(404).json({ error: "not_found" }); return; }

  const vaultRows = db.prepare("SELECT service FROM agent_vault WHERE agent_id = ?")
    .all(req.params.id) as { service: string }[];
  const connected = new Set(vaultRows.map(r => r.service));

  const scopeRows = db.prepare("SELECT service, granted_by FROM agent_scopes WHERE agent_id = ?")
    .all(req.params.id) as { service: string; granted_by: string }[];
  const scopeMap = new Map(scopeRows.map(r => [r.service, r.granted_by]));

  const typeConfig = AGENT_TYPES[agent.agent_type] ?? AGENT_TYPES.custom;
  const typeServices = new Set(typeConfig.services);

  // All seeded proxy services from DB
  const dbServices = db.prepare("SELECT name FROM proxy_services ORDER BY name").all() as { name: string }[];

  // Order: AI providers → type-specific services → other proxy services
  const orderedServices = [
    "anthropic", "openai",
    ...typeConfig.services,
    ...dbServices.map(r => r.name).filter(s => !typeServices.has(s) && s !== "anthropic" && s !== "openai"),
  ];
  // Deduplicate while preserving order
  const seen = new Set<string>();
  const allServiceNames = orderedServices.filter(s => { if (seen.has(s)) return false; seen.add(s); return true; });

  res.json(allServiceNames.map(service => ({
    service,
    connected:    connected.has(service),
    oauth_path:   OAUTH_PATHS[service] ?? null,
    type_default: typeServices.has(service),
    auto:         ["env", "type_default"].includes(scopeMap.get(service) ?? ""),
  })));
});

// ---------- VAULT (store credential) ----------
agentsRouter.post("/:id/vault", (req, res) => {
  const { service, real_key } = req.body as { service: string; real_key: string };
  const agentId = req.params.id;

  const agent = db.prepare("SELECT id FROM agents WHERE id = ?").get(agentId);
  if (!agent) { res.status(404).json({ error: "agent_not_found" }); return; }

  const encryptedKey = encrypt(real_key, agentId);

  db.prepare(`
    INSERT INTO agent_vault (agent_id, service, encrypted_key)
    VALUES (?, ?, ?)
    ON CONFLICT (agent_id, service) DO UPDATE SET encrypted_key = excluded.encrypted_key
  `).run(agentId, service, encryptedKey);

  res.json({ ok: true, service, message: "Real key stored in vault. Agent never sees it." });
});

// ---------- GRANT SCOPE ----------
agentsRouter.post("/:id/scopes", async (req, res) => {
  const { service, granted_by } = req.body as { service: string; granted_by: string };
  const agentId = req.params.id;

  const agent = db.prepare("SELECT * FROM agents WHERE id = ?").get(agentId) as
    | { hcs_topic_id: string | null }
    | undefined;
  if (!agent) { res.status(404).json({ error: "agent_not_found" }); return; }

  const scopeId = randomUUID();

  // Log permission grant to Hedera HCS (proof that scope was granted)
  let hcsGrantTx: string | null = null;
  if (agent.hcs_topic_id) {
    try {
      const { logAuditEvent } = await import("../hedera/hcs");
      hcsGrantTx = await logAuditEvent(agent.hcs_topic_id, {
        agent_id: agentId,
        service: "fencepost",
        endpoint: "/scope/grant",
        method: "GRANT",
        decision: "approved",
        reason: `scope_granted:${service}:by:${granted_by}`,
        ts: new Date().toISOString(),
      });
    } catch (err) {
      console.warn("[HCS] Scope grant log failed:", err);
    }
  }

  db.prepare(`
    INSERT INTO agent_scopes (id, agent_id, service, granted_by, hcs_grant_tx)
    VALUES (?, ?, ?, ?, ?)
  `).run(scopeId, agentId, service, granted_by, hcsGrantTx);

  res.status(201).json({ id: scopeId, agent_id: agentId, service, hcs_grant_tx: hcsGrantTx });
});

// ---------- REVOKE ----------
agentsRouter.delete("/:id", async (req, res) => {
  const agentId = req.params.id;
  const agent = db.prepare("SELECT * FROM agents WHERE id = ?").get(agentId) as
    | { nft_serial: number | null }
    | undefined;

  if (!agent) { res.status(404).json({ error: "not_found" }); return; }

  // Burn identity NFT on Hedera
  if (agent.nft_serial) {
    try {
      const tokenId = (
        db.prepare("SELECT value FROM hedera_config WHERE key = 'hts_agent_nft_token_id'").get() as
          | { value: string }
          | undefined
      )?.value;
      if (tokenId) await burnAgentNft(tokenId, agent.nft_serial);
    } catch (err) {
      console.warn("[HTS] NFT burn failed:", err);
    }
  }

  db.prepare("UPDATE agents SET revoked_at = unixepoch(), status = 'revoked' WHERE id = ?").run(agentId);
  res.json({ ok: true, message: "Agent revoked. NFT burned on Hedera." });
});

// ---------- FREEZE ----------
agentsRouter.post("/:id/freeze", async (req, res) => {
  const agentId = req.params.id;
  const agent = db.prepare("SELECT * FROM agents WHERE id = ? AND revoked_at IS NULL").get(agentId) as
    | { hcs_topic_id: string | null; name: string; status: string }
    | undefined;

  if (!agent) { res.status(404).json({ error: "not_found" }); return; }
  if (agent.status === "frozen") { res.json({ ok: true, message: "Already frozen." }); return; }

  db.prepare("UPDATE agents SET status = 'frozen' WHERE id = ?").run(agentId);

  // Write AGENT_FROZEN to HCS — permanent proof of when it was frozen
  if (agent.hcs_topic_id) {
    const { logAuditEvent } = await import("../hedera/hcs");
    logAuditEvent(agent.hcs_topic_id, {
      agent_id: agentId,
      service:  "fencepost",
      endpoint: "/freeze",
      method:   "FREEZE",
      decision: "blocked",
      reason:   "agent_frozen",
      ts:       new Date().toISOString(),
    }).catch((err: Error) => console.warn("[HCS] Freeze log failed:", err.message));
  }

  const network = process.env.HEDERA_NETWORK ?? "testnet";
  console.log(`[Freeze] Agent '${agent.name}' frozen`);

  res.json({
    ok:      true,
    status:  "frozen",
    message: `Agent '${agent.name}' frozen. All requests blocked immediately.`,
    proof:   agent.hcs_topic_id
      ? `https://hashscan.io/${network}/topic/${agent.hcs_topic_id}`
      : null,
  });
});

// ---------- UNFREEZE ----------
agentsRouter.post("/:id/unfreeze", async (req, res) => {
  const agentId = req.params.id;
  const agent = db.prepare("SELECT * FROM agents WHERE id = ? AND revoked_at IS NULL").get(agentId) as
    | { hcs_topic_id: string | null; name: string; status: string }
    | undefined;

  if (!agent) { res.status(404).json({ error: "not_found" }); return; }
  if (agent.status !== "frozen") { res.json({ ok: true, message: "Not frozen." }); return; }

  db.prepare("UPDATE agents SET status = 'active' WHERE id = ?").run(agentId);

  if (agent.hcs_topic_id) {
    const { logAuditEvent } = await import("../hedera/hcs");
    logAuditEvent(agent.hcs_topic_id, {
      agent_id: agentId,
      service:  "fencepost",
      endpoint: "/unfreeze",
      method:   "UNFREEZE",
      decision: "approved",
      reason:   "agent_unfrozen",
      ts:       new Date().toISOString(),
    }).catch((err: Error) => console.warn("[HCS] Unfreeze log failed:", err.message));
  }

  console.log(`[Freeze] Agent '${agent.name}' unfrozen`);
  res.json({ ok: true, status: "active", message: `Agent '${agent.name}' is active again.` });
});

// ---------- GET RULES ----------
agentsRouter.get("/:id/rules", (req, res) => {
  const rules = db.prepare(
    "SELECT * FROM agent_rules WHERE agent_id = ? ORDER BY priority DESC"
  ).all(req.params.id);
  res.json(rules);
});

// ---------- ADD RULE ----------
agentsRouter.post("/:id/rules", (req, res) => {
  const { method = "*", path_pattern = "*", action, priority = 0 } = req.body as {
    method?: string; path_pattern?: string; action: string; priority?: number;
  };

  if (!["allow", "require_approval", "deny"].includes(action)) {
    res.status(400).json({ error: "action must be allow | require_approval | deny" });
    return;
  }

  const agent = db.prepare("SELECT id FROM agents WHERE id = ?").get(req.params.id);
  if (!agent) { res.status(404).json({ error: "not_found" }); return; }

  const ruleId = randomUUID();
  db.prepare(`
    INSERT INTO agent_rules (id, agent_id, method, path_pattern, action, priority)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(ruleId, req.params.id, method.toUpperCase(), path_pattern, action, Number(priority));

  res.status(201).json({ id: ruleId, agent_id: req.params.id, method: method.toUpperCase(), path_pattern, action, priority });
});

// ---------- DELETE RULE ----------
agentsRouter.delete("/:id/rules/:ruleId", (req, res) => {
  const changes = db.prepare(
    "DELETE FROM agent_rules WHERE id = ? AND agent_id = ?"
  ).run(req.params.ruleId, req.params.id).changes;

  if (!changes) { res.status(404).json({ error: "not_found" }); return; }
  res.json({ ok: true });
});
