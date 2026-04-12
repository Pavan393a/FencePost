/**
 * OAUTH CONNECT ROUTES
 * Main path for connecting SaaS providers without exposing raw credentials.
 * Currently supports Google (Gmail, Drive, Calendar).
 *
 * PRODUCT RULE: The agent only ever holds fp_live_xxx.
 * Fencepost holds the OAuth token. The user authorizes Fencepost, not the agent.
 *
 * Flow:
 *   GET /auth/google/connect?agent_id=xxx&service=gmail
 *     → redirect to Google OAuth consent screen with minimal scopes
 *   GET /auth/google/callback?code=xxx&state=agentId:service
 *     → exchange code for tokens
 *     → store refresh_token (or access_token) in vault, encrypted
 *     → auto-grant service scope
 *     → redirect to dashboard
 */
import { Router } from "express";
import { randomUUID } from "crypto";
import { db } from "../db/client";
import { encrypt } from "../crypto/vault";

export const oauthRouter = Router();

const GOOGLE_AUTH_URL  = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";

// Least-privilege scopes per service
const GOOGLE_SERVICE_CONFIG: Record<string, { service: string; scopes: string }> = {
  gmail: {
    service: "gmail",
    scopes:  [
      "https://www.googleapis.com/auth/gmail.send",
      "https://www.googleapis.com/auth/gmail.readonly",
    ].join(" "),
  },
  gdrive: {
    service: "gdrive",
    scopes:  "https://www.googleapis.com/auth/drive.readonly",
  },
  gcalendar: {
    service: "gcalendar",
    scopes:  "https://www.googleapis.com/auth/calendar.events",
  },
};

// ── Connect ──────────────────────────────────────────────────────────────────

oauthRouter.get("/google/connect", (req, res) => {
  const { agent_id, service = "gmail" } = req.query as { agent_id?: string; service?: string };

  if (!agent_id) {
    res.status(400).json({ error: "agent_id required" });
    return;
  }

  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId) {
    res.status(503).json({
      error:   "oauth_not_configured",
      message: "Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to .env to enable Google Connect.",
    });
    return;
  }

  const cfg    = GOOGLE_SERVICE_CONFIG[service as string] ?? GOOGLE_SERVICE_CONFIG.gmail;
  const appUrl = process.env.APP_BASE_URL ?? `http://localhost:${process.env.PORT ?? 3000}`;

  const params = new URLSearchParams({
    client_id:     clientId,
    redirect_uri:  `${appUrl}/auth/google/callback`,
    response_type: "code",
    scope:         cfg.scopes,
    access_type:   "offline",   // request refresh_token
    prompt:        "consent",   // force refresh_token every connect
    state:         `${agent_id}:${cfg.service}`,
  });

  res.redirect(`${GOOGLE_AUTH_URL}?${params}`);
});

// ── Callback ─────────────────────────────────────────────────────────────────

oauthRouter.get("/google/callback", async (req, res) => {
  const { code, state, error } = req.query as {
    code?: string; state?: string; error?: string;
  };

  if (error) {
    console.warn("[OAuth] Google returned error:", error);
    res.redirect(`/?connect_error=${encodeURIComponent(error)}`);
    return;
  }

  if (!code || !state) {
    res.status(400).send("Missing code or state");
    return;
  }

  const [agentId, service] = state.split(":");
  if (!agentId || !service) {
    res.status(400).send("Malformed state");
    return;
  }

  const clientId     = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const appUrl       = process.env.APP_BASE_URL ?? `http://localhost:${process.env.PORT ?? 3000}`;

  if (!clientId || !clientSecret) {
    res.status(503).send("OAuth not configured server-side");
    return;
  }

  // Exchange auth code for tokens
  const tokenRes = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id:     clientId,
      client_secret: clientSecret,
      redirect_uri:  `${appUrl}/auth/google/callback`,
      grant_type:    "authorization_code",
    }),
  });

  const tokens = await tokenRes.json() as {
    access_token?:       string;
    refresh_token?:      string;
    error?:              string;
    error_description?:  string;
  };

  if (tokens.error || !tokens.access_token) {
    console.error("[OAuth] Token exchange failed:", tokens.error, tokens.error_description);
    res.redirect(`/?connect_error=${encodeURIComponent(tokens.error ?? "token_exchange_failed")}`);
    return;
  }

  // Prefer refresh_token (doesn't expire) — falls back to access_token for demo
  const credential = tokens.refresh_token ?? tokens.access_token;

  db.prepare(`
    INSERT INTO agent_vault (agent_id, service, encrypted_key)
    VALUES (?, ?, ?)
    ON CONFLICT (agent_id, service) DO UPDATE SET encrypted_key = excluded.encrypted_key
  `).run(agentId, service, encrypt(credential, agentId));

  // Auto-grant scope if not already present
  const scopeExists = db.prepare(
    "SELECT id FROM agent_scopes WHERE agent_id = ? AND service = ?"
  ).get(agentId, service);

  if (!scopeExists) {
    db.prepare(`
      INSERT INTO agent_scopes (id, agent_id, service, granted_by)
      VALUES (?, ?, ?, ?)
    `).run(randomUUID(), agentId, service, "google_oauth");
  }

  const hasRefresh = !!tokens.refresh_token;
  console.log(`[OAuth] ${service} connected for agent ${agentId} (refresh_token: ${hasRefresh})`);
  res.redirect(`/?connected=${encodeURIComponent(service)}&agent_id=${encodeURIComponent(agentId)}`);
});
