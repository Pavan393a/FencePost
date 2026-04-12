import { Request, Response, NextFunction } from "express";
import { db } from "../db/client";

// Validates the Fencepost token in Authorization header
// Attaches the resolved agent record to req for downstream middleware
export async function checkIdentity(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith("Bearer fp_")) {
    return res.status(401).json({ error: "missing_fencepost_token" });
  }

  const token = authHeader.slice(7);
  const agent = await db.query(
    "SELECT * FROM agents WHERE token = $1 AND revoked_at IS NULL",
    [token]
  );

  if (!agent.rows[0]) {
    return res.status(401).json({ error: "invalid_or_revoked_token" });
  }

  (req as any).agent = agent.rows[0];
  next();
}
