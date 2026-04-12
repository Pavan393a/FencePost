/**
 * SERVICES API
 * Registry of upstream services that agents can proxy through.
 *
 * GET  /api/services         — list all registered services
 * POST /api/services         — register a new service (or update target URL)
 *
 * Well-known services (gmail, stripe, slack, github, etc.) are seeded
 * automatically at startup. Use POST to add custom upstream targets.
 */
import { Router } from "express";
import { db } from "../db/client";

export const servicesRouter = Router();

// ---------- LIST ----------
servicesRouter.get("/", (_req, res) => {
  const services = db.prepare(
    "SELECT name, target_url, auth_header, auth_prefix FROM proxy_services ORDER BY name"
  ).all();
  res.json(services);
});

// ---------- REGISTER / UPDATE ----------
servicesRouter.post("/", (req, res) => {
  const {
    name,
    target_url,
    auth_header = "authorization",
    auth_prefix = "Bearer ",
  } = req.body as {
    name: string;
    target_url: string;
    auth_header?: string;
    auth_prefix?: string;
  };

  if (!name || !target_url) {
    res.status(400).json({ error: "name and target_url are required" });
    return;
  }

  db.prepare(`
    INSERT INTO proxy_services (name, target_url, auth_header, auth_prefix)
    VALUES (?, ?, ?, ?)
    ON CONFLICT (name) DO UPDATE SET
      target_url  = excluded.target_url,
      auth_header = excluded.auth_header,
      auth_prefix = excluded.auth_prefix
  `).run(name, target_url, auth_header.toLowerCase(), auth_prefix);

  const port = process.env.PORT ?? 3000;
  res.status(201).json({
    ok: true,
    name,
    target_url,
    proxy_url: `http://localhost:${port}/proxy/${name}`,
    next_steps: [
      `Store agent credential: POST /api/agents/:id/vault  { service: "${name}", real_key: "..." }`,
      `Grant scope:            POST /api/agents/:id/scopes { service: "${name}" }`,
      `Point your agent at:    http://localhost:${port}/proxy/${name}`,
    ],
  });
});
