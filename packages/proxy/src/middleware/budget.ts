import { Request, Response, NextFunction } from "express";
import { db } from "../db/client";
import { logToHCS } from "../hedera/audit";

// Checks if the agent has remaining budget this month
export async function checkBudget(req: Request, res: Response, next: NextFunction) {
  const agent = (req as any).agent;

  const result = await db.query(
    `SELECT budget_limit_usd, spent_usd_this_month
     FROM agent_budgets WHERE agent_id = $1`,
    [agent.id]
  );

  const budget = result.rows[0];
  if (!budget) return next(); // no budget set = unlimited (warn in dashboard)

  if (budget.spent_usd_this_month >= budget.budget_limit_usd) {
    await logToHCS(agent.id, "budget", "monthly_limit", "blocked", "budget_exhausted");
    return res.status(402).json({
      error: "budget_exhausted",
      spent: budget.spent_usd_this_month,
      limit: budget.budget_limit_usd,
      message: "Monthly budget exhausted. Human approval required to continue."
    });
  }

  (req as any).budget = budget;
  next();
}
