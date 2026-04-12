/**
 * FORWARD
 * Atom: all checks passed → retrieve real key from vault → call real API.
 *
 * DATA FLOW:
 *   executeRequest(agentId, service, method, path, body)
 *     → resolveService  → static map (anthropic/openai) or DB (gmail/stripe/…)
 *     → vault lookup    → decrypt real API key
 *     → fetch upstream  → real API call
 *     → estimateCost    → token usage → USD
 *     → return { status, data, costUsd }
 *
 *   makeForwardHandler wraps executeRequest for the live proxy path:
 *     → update budget → log to HCS/SQLite → respond to agent
 *
 *   approvals.ts calls executeRequest directly when a human approves a held request.
 *   Same function — no duplication.
 */
import { Request, Response } from "express";
import { db } from "../db/client";
import { decrypt } from "../crypto/vault";
import { logAuditEvent, hashscanUrl } from "../hedera/hcs";
import { saveAuditEvent, broadcastEvent } from "../api/audit";

// ── Service registry ──────────────────────────────────────────────────────────

interface ServiceDef {
  baseUrl: string;
  applyAuth: (headers: Record<string, string>, realKey: string) => void;
}

// Static definitions for LLM providers (special header handling)
const SERVICES: Record<string, ServiceDef> = {
  anthropic: {
    baseUrl: "https://api.anthropic.com",
    applyAuth: (h, key) => {
      delete h["authorization"];
      h["x-api-key"] = key;
      h["anthropic-version"] = h["anthropic-version"] ?? "2023-06-01";
    },
  },
  openai: {
    baseUrl: "https://api.openai.com",
    applyAuth: (h, key) => { h["authorization"] = `Bearer ${key}`; },
  },
};

const HOP_BY_HOP = new Set([
  "host", "connection", "keep-alive", "transfer-encoding",
  "te", "trailer", "upgrade", "proxy-authorization", "proxy-authenticate",
  "content-length",
]);

/** Static map first, DB lookup for generic /proxy/:service routes. */
function resolveService(service: string): ServiceDef | null {
  if (SERVICES[service]) return SERVICES[service];

  const row = db.prepare(
    "SELECT target_url, auth_header, auth_prefix FROM proxy_services WHERE name = ?"
  ).get(service) as { target_url: string; auth_header: string; auth_prefix: string } | undefined;

  if (!row) return null;

  return {
    baseUrl: row.target_url,
    applyAuth: (headers, key) => {
      delete headers["authorization"];
      headers[row.auth_header.toLowerCase()] = `${row.auth_prefix}${key}`;
    },
  };
}

// ── Shared execution core ─────────────────────────────────────────────────────

export interface ExecuteResult {
  status: number;
  data: unknown;
  costUsd: number;
}

// Services that require application/x-www-form-urlencoded instead of JSON.
// Stripe is the primary case — its REST API does not accept application/json.
const FORM_ENCODED_SERVICES = new Set(["stripe"]);

/**
 * Recursively flatten a nested object into Stripe-style form params.
 * { metadata: { key: "val" } } → [["metadata[key]", "val"]]
 */
function toFormEntries(obj: unknown, prefix = ""): [string, string][] {
  if (obj === null || obj === undefined) return [];
  if (typeof obj !== "object" || Array.isArray(obj)) {
    return prefix ? [[prefix, String(obj)]] : [];
  }
  const entries: [string, string][] = [];
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    const key = prefix ? `${prefix}[${k}]` : k;
    entries.push(...toFormEntries(v, key));
  }
  return entries;
}

function serializeBody(
  service: string,
  method: string,
  body: unknown
): { contentType: string; serialized: string | undefined } {
  if (["GET", "HEAD"].includes(method) || body === undefined || body === null) {
    return { contentType: "application/json", serialized: undefined };
  }
  if (FORM_ENCODED_SERVICES.has(service) && typeof body === "object") {
    const params = new URLSearchParams(toFormEntries(body));
    return { contentType: "application/x-www-form-urlencoded", serialized: params.toString() };
  }
  return { contentType: "application/json", serialized: JSON.stringify(body) };
}

/**
 * Core HTTP execution — used by both the live proxy and the approval handler.
 * Resolves service, decrypts vault credential, forwards request, returns response.
 * Throws on vault miss or unknown service so callers can handle errors cleanly.
 */
export async function executeRequest(
  agentId: string,
  service: string,
  method: string,
  path: string,
  body: unknown,
  query = ""
): Promise<ExecuteResult> {
  const svc = resolveService(service);
  if (!svc) throw new Error(`Service '${service}' is not registered`);

  const vaultRow = db.prepare(
    "SELECT encrypted_key FROM agent_vault WHERE agent_id = ? AND service = ?"
  ).get(agentId, service) as { encrypted_key: string } | undefined;
  if (!vaultRow) throw new Error(`No vault credential for service '${service}'`);

  const realKey = decrypt(vaultRow.encrypted_key, agentId);

  const { contentType, serialized } = serializeBody(service, method, body);

  const headers: Record<string, string> = {
    "content-type": contentType,
    "host": new URL(svc.baseUrl).host,
  };
  svc.applyAuth(headers, realKey);

  const upstreamUrl = `${svc.baseUrl}${path}${query ? "?" + query : ""}`;
  const upstreamRes = await fetch(upstreamUrl, {
    method,
    headers,
    body: serialized,
  });

  const data = await upstreamRes.json().catch(() => ({}));
  return { status: upstreamRes.status, data, costUsd: estimateCost(service, data) };
}

// ── Express middleware wrapper ────────────────────────────────────────────────

export function makeForwardHandler(service: string) {
  return async function forward(req: Request, res: Response) {
    const agent = req.agent!;

    if (!resolveService(service)) {
      res.status(503).json({
        error: "unknown_service",
        message: `Service '${service}' is not registered. Add it via POST /api/services.`,
      });
      return;
    }

    const query = req.url.includes("?") ? req.url.split("?")[1] : "";

    let result: ExecuteResult;
    try {
      result = await executeRequest(agent.id, service, req.method, req.path, req.body, query);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes("vault credential")) {
        res.status(503).json({ error: "vault_miss", message: msg });
      } else if (msg.includes("not registered")) {
        res.status(503).json({ error: "unknown_service", message: msg });
      } else {
        console.error("[forward] fetch error:", err);
        res.status(502).json({ error: "upstream_unreachable", detail: msg });
      }
      return;
    }

    // Update budget
    if (result.costUsd > 0) {
      db.prepare("UPDATE agent_budgets SET spent_usd = spent_usd + ? WHERE agent_id = ?")
        .run(result.costUsd, agent.id);
    }

    // Audit event
    const auditEvent = {
      agent_id: agent.id,
      service,
      endpoint: req.path,
      method:   req.method,
      decision: "approved" as const,
      cost_usd: result.costUsd,
      ts:       new Date().toISOString(),
    };

    // HCS only when a rule explicitly matched (security-relevant)
    if (agent.hcs_topic_id && req.ruleMatched) {
      logAuditEvent(agent.hcs_topic_id, auditEvent)
        .then((txId) => {
          const ev = { ...auditEvent, hcs_tx_id: txId };
          saveAuditEvent(ev);
          broadcastEvent(ev);
        })
        .catch((err: Error) => {
          console.warn("[HCS] Audit log failed (non-fatal):", err.message);
          saveAuditEvent(auditEvent);
          broadcastEvent(auditEvent);
        });
    } else {
      saveAuditEvent(auditEvent);
      broadcastEvent(auditEvent);
    }

    res.status(result.status).json(result.data);
  };
}

// ── Cost estimation ───────────────────────────────────────────────────────────

function estimateCost(service: string, body: unknown): number {
  if (!body || typeof body !== "object") return 0;
  const b = body as Record<string, unknown>;

  if (service === "anthropic" && b.usage && typeof b.usage === "object") {
    const u = b.usage as Record<string, number>;
    return (u.input_tokens ?? 0) * 0.000003 + (u.output_tokens ?? 0) * 0.000015;
  }
  if (service === "openai" && b.usage && typeof b.usage === "object") {
    const u = b.usage as Record<string, number>;
    return (u.prompt_tokens ?? 0) * 0.000001 + (u.completion_tokens ?? 0) * 0.000002;
  }
  return 0;
}
