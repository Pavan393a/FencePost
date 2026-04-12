/**
 * CHECK 1 — IDENTITY
 * Atom: extract token from Authorization header → resolve agent record.
 * If no agent found, the call is dead here. Nothing else runs.
 *
 * DATA FLOW:
 *   Authorization: Bearer fp_live_xxx
 *     → SQLite: SELECT * FROM agents WHERE token = ? AND revoked_at IS NULL
 *     → found    → attach agent to req → next()
 *     → not found → 401
 */
import { Request, Response, NextFunction } from "express";
import { db } from "../db/client";

export interface Agent {
  id: string;
  name: string;
  owner: string;
  token: string;
  hcs_topic_id: string | null;
  nft_serial: number | null;
  created_at: number;
}

// Extend Express Request to carry the resolved agent and rule match flag
declare global {
  namespace Express {
    interface Request {
      agent?: Agent;
      ruleMatched?: boolean; // true only when an agent_rule explicitly matched (not default pass-through)
    }
  }
}

export function checkIdentity(req: Request, res: Response, next: NextFunction) {
  const auth = req.headers.authorization;
  if (!auth?.startsWith("Bearer fp_")) {
    res.status(401).json({ error: "missing_fencepost_token" });
    return;
  }

  const token = auth.slice(7); // strip "Bearer "
  const agent = db.prepare(
    "SELECT * FROM agents WHERE token = ? AND revoked_at IS NULL AND status != 'frozen'"
  ).get(token) as Agent | undefined;

  if (!agent) {
    // Check if frozen specifically so the error is clear
    const frozen = db.prepare(
      "SELECT 1 FROM agents WHERE token = ? AND status = 'frozen'"
    ).get(token);
    if (frozen) {
      res.status(403).json({ error: "agent_frozen", message: "This agent has been frozen. Contact your administrator." });
      return;
    }
    res.status(401).json({ error: "invalid_or_revoked_token" });
    return;
  }

  req.agent = agent;
  next();
}
