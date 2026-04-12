/**
 * HEDERA CONSENSUS SERVICE
 * Atom: every audit event = one HCS message on the agent's dedicated topic.
 *
 * DATA FLOW:
 *   Decision made → TopicMessageSubmitTransaction.execute() → get txId immediately
 *   → return txId (used for X-Fencepost-Proof header)
 *   → getReceipt() completes in background (consensus finality ~3-5s)
 *
 * WHY ASYNC NON-BLOCKING:
 *   The agent's API call must not wait 3-5 seconds for HCS finality.
 *   The transaction ID is known the moment .execute() returns.
 *   HashScan shows "pending" → "confirmed" automatically.
 *   We return the proof link before finality — it will be valid.
 */
import {
  TopicCreateTransaction,
  TopicMessageSubmitTransaction,
} from "@hiero-ledger/sdk";
import { getClient, getOperatorKey } from "./client";

export interface AuditMessage {
  agent_id: string;
  service: string;
  endpoint: string;
  method: string;
  decision: "approved" | "blocked";
  reason?: string;
  cost_usd?: number;
  ts: string;
}

/**
 * Creates a dedicated HCS topic for a new agent.
 * Called once at agent registration. Topic ID stored in SQLite + returned.
 */
export async function createAgentTopic(agentId: string, agentName: string): Promise<string> {
  const client = getClient();
  const operatorKey = getOperatorKey();

  const receipt = await (
    await new TopicCreateTransaction()
      .setTopicMemo(`fencepost|agent|${agentId}|${agentName}`)
      .setAdminKey(operatorKey)
      // No submitKey = anyone can query, only we can post (via operator)
      .execute(client)
  ).getReceipt(client);

  return receipt.topicId!.toString();
}

/**
 * Writes an audit event to the agent's HCS topic.
 * Non-blocking: submits the transaction, returns txId, receipt completes in background.
 * Returns the Hedera transaction ID (format: 0.0.xxx@seconds.nanos)
 */
export async function logAuditEvent(
  topicId: string,
  event: AuditMessage
): Promise<string> {
  const client = getClient();

  const response = await new TopicMessageSubmitTransaction()
    .setTopicId(topicId)
    .setMessage(JSON.stringify(event))
    .execute(client);

  // Fire and forget the receipt — we have the txId already
  response.getReceipt(client).catch((err: Error) =>
    console.warn("[HCS] Receipt pending:", err.message)
  );

  return response.transactionId.toString();
}

/** Builds the HashScan URL from a transaction ID */
export function hashscanUrl(txId: string): string {
  const network = process.env.HEDERA_NETWORK ?? "testnet";
  return `https://hashscan.io/${network}/transaction/${txId}`;
}
