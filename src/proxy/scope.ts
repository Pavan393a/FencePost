/**
 * CHECK 2 — SCOPE
 * Atom: is this specific agent permitted to call this specific service?
 * Runs after identity. Blocks + logs to HCS if not allowed.
 *
 * DATA FLOW:
 *   req.agent + service (from URL prefix)
 *     → SQLite: SELECT 1 FROM agent_scopes WHERE agent_id = ? AND service = ?
 *     → found    → next()
 *     → not found → log to HCS async → 403
 */
import { Request, Response, NextFunction } from "express";
import { db } from "../db/client";
import { logAuditEvent } from "../hedera/hcs";
import { saveAuditEvent } from "../api/audit";

export function checkScope(service: string) {
  return async function (req: Request, res: Response, next: NextFunction) {
    const agent = req.agent!;
    const allowed = db.prepare(
      "SELECT 1 FROM agent_scopes WHERE agent_id = ? AND service = ?"
    ).get(agent.id, service);

    if (!allowed) {
      // Log to Hedera (non-blocking) + local cache
      const event = {
        agent_id: agent.id,
        service,
        endpoint: req.path,
        method: req.method,
        decision: "blocked" as const,
        reason: "scope_denied",
        cost_usd: 0,
        ts: new Date().toISOString(),
      };

      logAndStore(agent.id, agent.hcs_topic_id, event);

      res.status(403).json({
        error: "scope_denied",
        message: `Agent '${agent.name}' is not permitted to call ${service}`,
      });
      return;
    }

    next();
  };
}

// Fire-and-forget: write to HCS + SQLite without blocking the response
function logAndStore(
  agentId: string,
  topicId: string | null,
  event: Parameters<typeof saveAuditEvent>[0]
) {
  (async () => {
    let hcsTxId: string | undefined;
    if (topicId) {
      try {
        hcsTxId = await logAuditEvent(topicId, event);
      } catch (err) {
        console.warn("[HCS] Write failed (non-fatal):", err);
      }
    }
    saveAuditEvent({ ...event, hcs_tx_id: hcsTxId });
  })();
}
