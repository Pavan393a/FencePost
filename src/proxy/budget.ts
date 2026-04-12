/**
 * CHECK 3 — BUDGET
 * Atom: has this agent spent more than its monthly allowance?
 * Runs after scope. Blocks + logs to HCS if over limit.
 *
 * DATA FLOW:
 *   req.agent
 *     → SQLite: SELECT spent_usd, limit_usd FROM agent_budgets WHERE agent_id = ?
 *     → spent < limit  → attach budget to req → next()
 *     → spent >= limit → log to HCS async → 402
 *     → no budget row  → next() (unlimited — warn in dashboard)
 */
import { Request, Response, NextFunction } from "express";
import { db } from "../db/client";
import { logAuditEvent } from "../hedera/hcs";
import { saveAuditEvent } from "../api/audit";

export interface Budget {
  limit_usd: number;
  spent_usd: number;
  fpc_balance: number;
}

declare global {
  namespace Express {
    interface Request {
      budget?: Budget;
    }
  }
}

export async function checkBudget(req: Request, res: Response, next: NextFunction) {
  const agent = req.agent!;
  const budget = db.prepare(
    "SELECT limit_usd, spent_usd, fpc_balance FROM agent_budgets WHERE agent_id = ?"
  ).get(agent.id) as Budget | undefined;

  if (!budget) {
    // No budget row = unlimited (allowed, but flagged in dashboard)
    next();
    return;
  }

  if (budget.spent_usd >= budget.limit_usd) {
    const event = {
      agent_id: agent.id,
      service: "budget",
      endpoint: req.path,
      method: req.method,
      decision: "blocked" as const,
      reason: "budget_exhausted",
      cost_usd: 0,
      ts: new Date().toISOString(),
    };

    // Log to HCS non-blocking
    if (agent.hcs_topic_id) {
      logAuditEvent(agent.hcs_topic_id, event).catch(
        (err: Error) => console.warn("[HCS] Write failed:", err.message)
      );
    }
    saveAuditEvent(event);

    res.status(402).json({
      error: "budget_exhausted",
      spent_usd: budget.spent_usd,
      limit_usd: budget.limit_usd,
      message: "Monthly budget exhausted. Increase limit in the Fencepost dashboard.",
    });
    return;
  }

  req.budget = budget;
  next();
}
