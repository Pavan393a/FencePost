/**
 * APPROVALS API
 * REST handlers for human approval workflow.
 *
 * GET  /api/approvals              — list all pending approvals
 * GET  /api/approvals/:id          — get single approval (agent polls this)
 * POST /api/approvals/:id/approve  — human approves: sign Hedera Scheduled Tx
 *                                    + execute the held request against upstream
 *                                    + store response so polling agent gets it
 * POST /api/approvals/:id/deny     — human denies: log to HCS, 403 to agent
 *
 * APPROVAL EXECUTION FLOW (PRD Flow 3):
 *   Human clicks Approve
 *     → sign Hedera Scheduled Transaction (on-chain proof)
 *     → executeRequest(agentId, service, method, endpoint, full_body)
 *     → store response_status + response_body in pending_approvals
 *     → update agent budget with cost
 *   Agent polls GET /api/approvals/:id
 *     → status: "approved", response: { ...real upstream response... }
 */
import { Router } from "express";
import { db } from "../db/client";
import { signApprovalSchedule } from "../hedera/scheduled";
import { logAuditEvent } from "../hedera/hcs";
import { broadcastEvent, saveAuditEvent } from "./audit";
import { executeRequest } from "../proxy/forward";

export const approvalsRouter = Router();

// ---------- LIST ----------
approvalsRouter.get("/", (_req, res) => {
  const approvals = db.prepare(`
    SELECT pa.*, a.name as agent_name
    FROM pending_approvals pa
    JOIN agents a ON a.id = pa.agent_id
    ORDER BY pa.created_at DESC
    LIMIT 50
  `).all();
  res.json(approvals);
});

// ---------- GET SINGLE (agent polls this) ----------
approvalsRouter.get("/:id", (req, res) => {
  const row = db.prepare(`
    SELECT pa.*, a.name as agent_name
    FROM pending_approvals pa
    JOIN agents a ON a.id = pa.agent_id
    WHERE pa.id = ?
  `).get(req.params.id) as any;

  if (!row) { res.status(404).json({ error: "not_found" }); return; }

  // Parse stored response body so the agent gets a real JSON object back
  let response: unknown = undefined;
  if (row.status === "approved" && row.response_body) {
    try { response = JSON.parse(row.response_body); } catch {}
  }

  res.json({ ...row, response });
});

// ---------- APPROVE ----------
approvalsRouter.post("/:id/approve", async (req, res) => {
  const approval = db.prepare(`
    SELECT pa.*, a.hcs_topic_id, a.name as agent_name
    FROM pending_approvals pa
    JOIN agents a ON a.id = pa.agent_id
    WHERE pa.id = ? AND pa.status = 'pending'
  `).get(req.params.id) as any;

  if (!approval) {
    res.status(404).json({ error: "not_found_or_already_resolved" });
    return;
  }

  // 1. Sign the Hedera Scheduled Transaction — this IS the on-chain approval proof
  let hcsTxId: string | null = null;
  if (approval.schedule_id) {
    try {
      hcsTxId = await signApprovalSchedule(approval.schedule_id);
      console.log(`[Approval] Signed schedule ${approval.schedule_id} → tx ${hcsTxId}`);
    } catch (err) {
      console.warn("[Scheduled] Sign failed (non-fatal):", err);
    }
  }

  // 2. Log HUMAN_APPROVED to HCS (separate audit event)
  if (approval.hcs_topic_id) {
    logAuditEvent(approval.hcs_topic_id, {
      agent_id: approval.agent_id,
      service:  approval.service,
      endpoint: approval.endpoint,
      method:   approval.method,
      decision: "approved",
      reason:   "human_approved",
      ts:       new Date().toISOString(),
    }).catch(() => {});
  }

  // 3. Execute the original held request — PRD: "Credential broker retrieves token → action executes"
  let responseStatus = 0;
  let responseBody:   unknown = null;
  let costUsd = 0;

  try {
    let parsedBody: unknown = {};
    try { parsedBody = JSON.parse(approval.full_body ?? "{}"); } catch {}

    const result = await executeRequest(
      approval.agent_id,
      approval.service,
      approval.method,
      approval.endpoint,
      parsedBody
    );
    responseStatus = result.status;
    responseBody   = result.data;
    costUsd        = result.costUsd;

    // Update agent budget with cost incurred
    if (costUsd > 0) {
      db.prepare("UPDATE agent_budgets SET spent_usd = spent_usd + ? WHERE agent_id = ?")
        .run(costUsd, approval.agent_id);
    }

    // Save to audit events table
    saveAuditEvent({
      agent_id: approval.agent_id,
      service:  approval.service,
      endpoint: approval.endpoint,
      method:   approval.method,
      decision: "approved",
      reason:   "human_approved",
      cost_usd: costUsd,
      hcs_tx_id: hcsTxId ?? undefined,
      ts:       new Date().toISOString(),
    });

    console.log(`[Approval] Executed ${approval.method} ${approval.service}${approval.endpoint} → HTTP ${responseStatus}`);
  } catch (err) {
    console.error("[Approval] Execution failed:", err);
    responseStatus = 502;
    responseBody   = { error: "execution_failed", detail: String(err) };
  }

  // 4. Persist resolution + response
  db.prepare(`
    UPDATE pending_approvals
    SET status = 'approved', hcs_tx_id = ?, resolved_at = unixepoch(),
        response_status = ?, response_body = ?
    WHERE id = ?
  `).run(hcsTxId, responseStatus, JSON.stringify(responseBody), req.params.id);

  // 5. Broadcast to dashboard
  broadcastEvent({
    id:          req.params.id,
    agent_id:    approval.agent_id,
    agent_name:  approval.agent_name,
    service:     approval.service,
    method:      approval.method,
    endpoint:    approval.endpoint,
    decision:    "approved",
    reason:      "human_approved",
    hcs_tx_id:   hcsTxId,
    schedule_id: approval.schedule_id,
    cost_usd:    costUsd,
    ts:          new Date().toISOString(),
    _type:       "approval_resolved",
  } as any);

  const network = process.env.HEDERA_NETWORK ?? "testnet";
  res.json({
    ok:          true,
    status:      "approved",
    executed:    responseStatus > 0,
    upstream_status: responseStatus,
    schedule_id: approval.schedule_id,
    hcs_tx_id:   hcsTxId,
    hashscan:    approval.schedule_id
      ? `https://hashscan.io/${network}/schedule/${approval.schedule_id}`
      : null,
  });
});

// ---------- DENY ----------
approvalsRouter.post("/:id/deny", async (req, res) => {
  const approval = db.prepare(`
    SELECT pa.*, a.hcs_topic_id, a.name as agent_name
    FROM pending_approvals pa
    JOIN agents a ON a.id = pa.agent_id
    WHERE pa.id = ? AND pa.status = 'pending'
  `).get(req.params.id) as any;

  if (!approval) {
    res.status(404).json({ error: "not_found_or_already_resolved" });
    return;
  }

  let hcsTxId: string | null = null;
  if (approval.hcs_topic_id) {
    try {
      hcsTxId = await logAuditEvent(approval.hcs_topic_id, {
        agent_id: approval.agent_id,
        service:  approval.service,
        endpoint: approval.endpoint,
        method:   approval.method,
        decision: "blocked",
        reason:   "human_denied",
        ts:       new Date().toISOString(),
      });
    } catch { console.warn("[HCS] Deny log failed"); }
  }

  db.prepare(`
    UPDATE pending_approvals
    SET status = 'denied', hcs_tx_id = ?, resolved_at = unixepoch()
    WHERE id = ?
  `).run(hcsTxId, req.params.id);

  saveAuditEvent({
    agent_id: approval.agent_id,
    service:  approval.service,
    endpoint: approval.endpoint,
    method:   approval.method,
    decision: "blocked",
    reason:   "human_denied",
    hcs_tx_id: hcsTxId ?? undefined,
    ts:       new Date().toISOString(),
  });

  broadcastEvent({
    id:         req.params.id,
    agent_id:   approval.agent_id,
    agent_name: approval.agent_name,
    service:    approval.service,
    method:     approval.method,
    endpoint:   approval.endpoint,
    decision:   "blocked",
    reason:     "human_denied",
    hcs_tx_id:  hcsTxId,
    ts:         new Date().toISOString(),
    _type:      "approval_resolved",
  } as any);

  res.json({ ok: true, status: "denied", hcs_tx_id: hcsTxId });
});
