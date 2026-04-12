/**
 * FENCEPOST SERVER
 * Wires all atoms into one Express application.
 *
 * PROXY CHAIN (5 checks):
 *   identity → scope → budget → approval → forward
 *
 * ROUTES:
 *   GET  /                         → dashboard
 *   POST /anthropic/*              → 5-check chain → Anthropic
 *   POST /openai/*                 → 5-check chain → OpenAI
 *
 *   POST   /api/agents             → register (HCS topic + HTS NFT + default rules)
 *   GET    /api/agents             → list
 *   GET    /api/agents/:id         → detail
 *   POST   /api/agents/:id/freeze  → freeze (HCS proof)
 *   POST   /api/agents/:id/unfreeze→ unfreeze (HCS proof)
 *   DELETE /api/agents/:id         → revoke (NFT burn)
 *   GET    /api/agents/:id/rules   → list rules
 *
 *   GET    /api/approvals          → list pending approvals
 *   GET    /api/approvals/:id      → get single (agent polls)
 *   POST   /api/approvals/:id/approve → human approves (Hedera Scheduled Tx)
 *   POST   /api/approvals/:id/deny    → human denies (HCS log)
 *
 *   GET    /api/events             → SSE real-time stream
 *   GET    /api/events/stats       → stat cards
 */
import "dotenv/config";
import express, { Request, Response, NextFunction } from "express";
import path from "path";

import { initSchema }        from "./db/schema";
import { checkIdentity }     from "./proxy/identity";
import { checkScope }        from "./proxy/scope";
import { checkBudget }       from "./proxy/budget";
import { checkApproval }     from "./proxy/approval";
import { makeForwardHandler } from "./proxy/forward";
import { agentsRouter }      from "./api/agents";
import { eventsRouter }      from "./api/events";
import { approvalsRouter }   from "./api/approvals";
import { servicesRouter }    from "./api/services";
import { oauthRouter }       from "./api/oauth";

const app = express();
app.use(express.json({ limit: "10mb" }));

// ── Database ────────────────────────────────────────────────────────────────
initSchema();
console.log("[DB] Schema ready");

// ── Static dashboard ────────────────────────────────────────────────────────
const dashboardDir = path.join(__dirname, "dashboard");
app.get("/",          (_req, res) => res.sendFile(path.join(dashboardDir, "index.html")));
app.get("/style.css", (_req, res) => res.sendFile(path.join(dashboardDir, "style.css")));
app.get("/app.js",    (_req, res) => res.sendFile(path.join(dashboardDir, "app.js")));

// ── Proxy routes — THE FENCE ─────────────────────────────────────────────────
// Every agent call to these routes passes through four checks before reaching
// the real API. This is the core of Fencepost.

// identity → scope → budget → approval → forward
app.use(
  "/anthropic",
  checkIdentity,
  checkScope("anthropic"),
  checkBudget,
  checkApproval("anthropic"),
  makeForwardHandler("anthropic")
);

app.use(
  "/openai",
  checkIdentity,
  checkScope("openai"),
  checkBudget,
  checkApproval("openai"),
  makeForwardHandler("openai")
);

// ── Generic proxy — /proxy/:service/* ────────────────────────────────────────
// Agents point any HTTP client at http://localhost:PORT/proxy/{service}
// instead of the real API base URL. One line change per service.
//
//   stripe.base_url = "http://localhost:3000/proxy/stripe"
//   gmail_base      = "http://localhost:3000/proxy/gmail"
//
// All five checks apply. Credential is stored in vault, agent never sees it.
app.use(
  "/proxy/:service",
  checkIdentity,
  (req: Request, res: Response, next: NextFunction) => checkScope(req.params.service)(req, res, next),
  checkBudget,
  (req: Request, res: Response, next: NextFunction) => checkApproval(req.params.service)(req, res, next),
  (req: Request, res: Response) => makeForwardHandler(req.params.service)(req, res)
);

// ── OAuth provider connect ────────────────────────────────────────────────────
app.use("/auth", oauthRouter);

// ── REST API ─────────────────────────────────────────────────────────────────
app.use("/api/agents",    agentsRouter);
app.use("/api/approvals", approvalsRouter);
app.use("/api/events",    eventsRouter);
app.use("/api/services",  servicesRouter);

app.get("/health", (_req, res) => res.json({ status: "ok", ts: new Date().toISOString() }));

// ── Start ────────────────────────────────────────────────────────────────────
const PORT = parseInt(process.env.PORT ?? "3000", 10);
app.listen(PORT, () => {
  console.log(`
╔═══════════════════════════════════════════════╗
║           FENCEPOST is running                ║
╠═══════════════════════════════════════════════╣
║  Dashboard   http://localhost:${PORT}            ║
║  Proxy       http://localhost:${PORT}/anthropic  ║
║              http://localhost:${PORT}/openai     ║
╚═══════════════════════════════════════════════╝

Next steps:
  1. Copy .env.example to .env
  2. Add HEDERA_ACCOUNT_ID + HEDERA_PRIVATE_KEY (portal.hedera.com)
  3. Open http://localhost:${PORT} → Register an agent
  4. Change your agent's base_url to http://localhost:${PORT}/anthropic
  `);
});
