import { Request, Response, NextFunction } from "express";
import { db } from "../db/client";
import { logToHCS } from "../hedera/audit";

// Checks if the agent's token scope allows this service + endpoint
export async function checkScope(req: Request, res: Response, next: NextFunction) {
  const agent = (req as any).agent;
  const service = req.path.split("/")[1]; // e.g. "anthropic", "openai"
  const endpoint = req.path;
  const method = req.method;

  const allowed = await db.query(
    `SELECT 1 FROM agent_scopes
     WHERE agent_id = $1 AND service = $2
     AND (endpoint_pattern IS NULL OR $3 LIKE endpoint_pattern)
     AND (method IS NULL OR method = $4)`,
    [agent.id, service, endpoint, method]
  );

  if (!allowed.rows[0]) {
    await logToHCS(agent.id, service, endpoint, "blocked", "scope_denied");
    return res.status(403).json({
      error: "scope_denied",
      message: `Agent ${agent.name} is not permitted to call ${method} ${endpoint}`
    });
  }

  next();
}
