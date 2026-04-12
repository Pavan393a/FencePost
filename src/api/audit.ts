/**
 * AUDIT — local SQLite cache + SSE broadcast hub
 *
 * Every audit event (approved or blocked) flows through here:
 *   1. Saved to SQLite (fast dashboard queries)
 *   2. Broadcast to all SSE clients (real-time dashboard)
 *
 * The canonical truth is Hedera HCS.
 * This is the read-optimised local mirror.
 */
import { db } from "../db/client";
import { randomUUID } from "crypto";
import { hashscanUrl } from "../hedera/hcs";
import { Response } from "express";

export interface AuditEventRow {
  agent_id: string;
  service: string;
  endpoint: string;
  method: string;
  decision: "approved" | "blocked";
  reason?: string;
  cost_usd?: number;
  ts: string;
  hcs_tx_id?: string;
}

export function saveAuditEvent(event: AuditEventRow) {
  try {
    db.prepare(`
      INSERT INTO audit_events
        (id, agent_id, service, endpoint, method, decision, reason, cost_usd, hcs_tx_id, created_at)
      VALUES
        (@id, @agent_id, @service, @endpoint, @method, @decision, @reason, @cost_usd, @hcs_tx_id, unixepoch())
    `).run({
      id: randomUUID(),
      agent_id: event.agent_id,
      service: event.service,
      endpoint: event.endpoint,
      method: event.method,
      decision: event.decision,
      reason: event.reason ?? null,
      cost_usd: event.cost_usd ?? 0,
      hcs_tx_id: event.hcs_tx_id ?? null,
    });
  } catch (err) {
    console.error("[audit] SQLite write failed:", err);
  }
}

// SSE client registry
const sseClients = new Set<Response>();

export function addSseClient(res: Response) {
  sseClients.add(res);
  res.on("close", () => sseClients.delete(res));
}

// broadcastEvent accepts any JSON-serialisable object.
// Standard audit rows carry hcs_tx_id; approval events carry _type and extra fields.
export function broadcastEvent(event: Record<string, unknown>) {
  const hcsTxId = typeof event.hcs_tx_id === "string" ? event.hcs_tx_id : undefined;
  const payload = { ...event, proof_url: hcsTxId ? hashscanUrl(hcsTxId) : null };
  const data = `data: ${JSON.stringify(payload)}\n\n`;
  for (const client of sseClients) {
    client.write(data);
  }
}
