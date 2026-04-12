/**
 * SSE EVENTS STREAM
 * Atom: Server-Sent Events — server pushes to browser, no polling needed.
 * Browser connects once. Every new audit event arrives in real-time.
 *
 * DATA FLOW:
 *   Browser: GET /api/events
 *   Server:  keeps connection open, Content-Type: text/event-stream
 *   New audit event → broadcastEvent() → data: {...}\n\n → browser
 *   Browser: parses event, appends row to audit log table
 */
import { Router } from "express";
import { addSseClient } from "./audit";
import { db } from "../db/client";

export const eventsRouter = Router();

eventsRouter.get("/", (req, res) => {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  // Send last 20 events immediately so dashboard loads with data
  const recent = db.prepare(
    "SELECT * FROM audit_events ORDER BY created_at DESC LIMIT 20"
  ).all() as Record<string, unknown>[];

  for (const event of recent.reverse()) {
    res.write(`data: ${JSON.stringify(Object.assign({}, event, { _replay: true }))}\n\n`);
  }

  addSseClient(res);
});

// Stats endpoint for dashboard header cards
eventsRouter.get("/stats", (_req, res) => {
  const stats = db.prepare(`
    SELECT
      COUNT(*) FILTER (WHERE decision = 'approved') as approved_today,
      COUNT(*) FILTER (WHERE decision = 'blocked')  as blocked_today,
      ROUND(SUM(cost_usd), 4)                        as cost_today,
      COUNT(DISTINCT agent_id)                       as active_agents
    FROM audit_events
    WHERE created_at >= unixepoch() - 86400
  `).get() as Record<string, unknown>;

  const totalAgents = (db.prepare(
    "SELECT COUNT(*) as n FROM agents WHERE revoked_at IS NULL"
  ).get() as { n: number }).n;

  const pendingApprovals = (db.prepare(
    "SELECT COUNT(*) as n FROM pending_approvals WHERE status = 'pending'"
  ).get() as { n: number }).n;

  res.json(Object.assign({}, stats, { total_agents: totalAgents, pending_approvals: pendingApprovals }));
});
