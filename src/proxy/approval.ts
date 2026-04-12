/**
 * CHECK 4 — APPROVAL GATE
 * Atom: does this action require human approval before it executes?
 * Runs after identity, scope, and budget. Only reached if all three pass.
 *
 * DATA FLOW:
 *   req.agent + service + method + path
 *     → look up agent_rules: method match + path pattern match
 *     → action = 'allow'            → next() (forward as normal)
 *     → action = 'deny'             → 403 immediately
 *     → action = 'require_approval' → create pending record
 *                                   → create Hedera Scheduled Transaction
 *                                   → return 202 (agent waits)
 *     → no rules match              → allow (backward compatible default)
 *
 * RULE MATCHING:
 *   Rules ordered by priority DESC. First match wins.
 *   method value of star matches any HTTP method.
 *   path_pattern value of star matches any path.
 *   path_pattern like star/send matches any path ending in /send.
 */
import { Request, Response, NextFunction } from "express";
import { randomUUID } from "crypto";
import { db } from "../db/client";
import { createApprovalSchedule } from "../hedera/scheduled";
import { logAuditEvent } from "../hedera/hcs";
import { broadcastEvent } from "../api/audit";

interface AgentRule {
  id: string;
  method: string;
  path_pattern: string;
  action: "allow" | "require_approval" | "deny";
  priority: number;
}

/**
 * Simple glob-style pattern matching.
 * '*' matches any sequence of characters.
 * Case-insensitive.
 */
function matchesPattern(pattern: string, value: string): boolean {
  if (pattern === "*") return true;
  const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
  return new RegExp(`^${escaped}$`, "i").test(value);
}

export function checkApproval(service: string) {
  return async function (req: Request, res: Response, next: NextFunction) {
    const agent = req.agent!;

    // Load rules for this agent, most specific (highest priority) first
    const rules = db.prepare(
      "SELECT id, method, path_pattern, action, priority FROM agent_rules WHERE agent_id = ? ORDER BY priority DESC"
    ).all(agent.id) as AgentRule[];

    // No rules = allow (backward compatible — existing agents unaffected)
    if (!rules.length) {
      next();
      return;
    }

    // First matching rule wins
    const matched = rules.find(r =>
      (r.method === "*" || r.method.toUpperCase() === req.method.toUpperCase()) &&
      matchesPattern(r.path_pattern, req.path)
    );

    // No match = allow (default open — rules only restrict, not block by default)
    // Don't set ruleMatched: no rule evaluated, just pass through silently
    if (!matched) {
      next();
      return;
    }

    // Explicit allow rule matched — flag it so forward.ts writes proof to HCS
    if (matched.action === "allow") {
      req.ruleMatched = true;
      next();
      return;
    }

    // DENY — blocked by rule, no approval offered
    if (matched.action === "deny") {
      const event = {
        agent_id:  agent.id,
        service,
        endpoint:  req.path,
        method:    req.method,
        decision:  "blocked" as const,
        reason:    "rule_denied",
        cost_usd:  0,
        ts:        new Date().toISOString(),
      };
      if (agent.hcs_topic_id) {
        logAuditEvent(agent.hcs_topic_id, event).catch(() => {});
      }
      broadcastEvent(event);
      res.status(403).json({ error: "rule_denied", message: "This action is not permitted for this agent." });
      return;
    }

    // REQUIRE_APPROVAL — hold the request, notify human
    const requestId = randomUUID();
    const bodyPreview = JSON.stringify(req.body ?? {}).slice(0, 500);
    const actionLabel = `${req.method} ${service}${req.path}`;

    // Create Hedera Scheduled Transaction — proof the request was held
    let scheduleId: string | null = null;
    if (agent.hcs_topic_id) {
      try {
        scheduleId = await createApprovalSchedule(
          agent.hcs_topic_id,
          agent.id,
          actionLabel,
          requestId
        );
        console.log(`[Scheduled] Created schedule ${scheduleId} for approval ${requestId}`);
      } catch (err) {
        console.warn("[Scheduled] Schedule creation failed (non-fatal):", err);
      }
    }

    // Store pending approval in SQLite — full_body kept for re-execution on approve
    const fullBody = JSON.stringify(req.body ?? {});
    db.prepare(`
      INSERT INTO pending_approvals
        (id, agent_id, service, method, endpoint, body_preview, full_body, status, schedule_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)
    `).run(requestId, agent.id, service, req.method, req.path, bodyPreview, fullBody, scheduleId);

    // Broadcast to dashboard so the approval card appears immediately
    const pendingEvent = {
      id:          requestId,
      agent_id:    agent.id,
      agent_name:  agent.name,
      service,
      method:      req.method,
      endpoint:    req.path,
      body_preview: bodyPreview,
      status:      "pending",
      schedule_id: scheduleId,
      decision:    "pending" as const,
      ts:          new Date().toISOString(),
    };
    broadcastEvent({ ...pendingEvent, _type: "approval_request" });

    console.log(`[Approval] Agent '${agent.name}' needs approval for ${actionLabel} (id: ${requestId})`);

    // Agent gets 202 — it should poll /api/approvals/:id for resolution
    res.status(202).json({
      status:     "pending_approval",
      request_id: requestId,
      action:     actionLabel,
      schedule_id: scheduleId,
      message:    "This action requires human approval. Poll /api/approvals/" + requestId + " for status.",
    });
  };
}
