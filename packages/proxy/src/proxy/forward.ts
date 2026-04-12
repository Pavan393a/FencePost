import { Request, Response } from "express";
import { db } from "../db/client";
import { logToHCS } from "../hedera/audit";

const REAL_ENDPOINTS: Record<string, string> = {
  anthropic: "https://api.anthropic.com",
  openai:    "https://api.openai.com",
};

// Retrieves real API key from vault, forwards the call, logs result to HCS
async function forwardCall(service: string, req: Request, res: Response) {
  const agent = (req as any).agent;

  // Get the real API key from the encrypted vault
  const vaultResult = await db.query(
    "SELECT decrypted_key FROM agent_vault WHERE agent_id = $1 AND service = $2",
    [agent.id, service]
  );
  const realKey = vaultResult.rows[0]?.decrypted_key;
  if (!realKey) {
    return res.status(500).json({ error: "vault_miss", service });
  }

  const target = REAL_ENDPOINTS[service];
  const targetPath = req.path.replace(`/${service}`, "");
  const targetUrl = `${target}${targetPath}`;

  try {
    const upstream = await fetch(targetUrl, {
      method: req.method,
      headers: {
        ...req.headers as Record<string, string>,
        authorization: `Bearer ${realKey}`,
        host: new URL(target).host,
      },
      body: req.method !== "GET" ? JSON.stringify(req.body) : undefined,
    });

    const data = await upstream.json();

    // Estimate cost and update budget counter
    const costUsd = estimateCost(service, data);
    if (costUsd > 0) {
      await db.query(
        "UPDATE agent_budgets SET spent_usd_this_month = spent_usd_this_month + $1 WHERE agent_id = $2",
        [costUsd, agent.id]
      );
    }

    // Log the approved action to Hedera HCS
    const txId = await logToHCS(agent.id, service, targetPath, "approved");

    // Attach HashScan proof link in response headers
    if (txId) {
      const network = process.env.HEDERA_NETWORK ?? "testnet";
      res.setHeader(
        "X-Fencepost-Proof",
        `https://hashscan.io/${network}/transaction/${txId}`
      );
    }

    res.status(upstream.status).json(data);
  } catch (err) {
    await logToHCS(agent.id, service, targetPath, "blocked", "upstream_error");
    res.status(502).json({ error: "upstream_error" });
  }
}

function estimateCost(service: string, responseBody: any): number {
  if (service === "anthropic" && responseBody?.usage) {
    const { input_tokens = 0, output_tokens = 0 } = responseBody.usage;
    return (input_tokens * 0.000003) + (output_tokens * 0.000015);
  }
  if (service === "openai" && responseBody?.usage) {
    const { prompt_tokens = 0, completion_tokens = 0 } = responseBody.usage;
    return (prompt_tokens * 0.000001) + (completion_tokens * 0.000002);
  }
  return 0;
}

export const proxyToAnthropic = (req: Request, res: Response) => forwardCall("anthropic", req, res);
export const proxyToOpenAI    = (req: Request, res: Response) => forwardCall("openai", req, res);
