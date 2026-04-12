import {
  Client,
  AccountId,
  PrivateKey,
  TopicMessageSubmitTransaction,
  TopicCreateTransaction,
} from "@hiero-ledger/sdk";

let hederaClient: Client;

export function getHederaClient(): Client {
  if (!hederaClient) {
    hederaClient = Client.forName(process.env.HEDERA_NETWORK ?? "testnet")
      .setOperator(
        AccountId.fromString(process.env.HEDERA_ACCOUNT_ID!),
        PrivateKey.fromStringECDSA(process.env.HEDERA_PRIVATE_KEY!)
      );
  }
  return hederaClient;
}

// Creates a dedicated HCS audit topic for a new agent
export async function createAgentAuditTopic(agentId: string): Promise<string> {
  const client = getHederaClient();
  const operatorKey = PrivateKey.fromStringECDSA(process.env.HEDERA_PRIVATE_KEY!);

  const { topicId } = await (
    await new TopicCreateTransaction()
      .setTopicMemo(`fencepost:agent:${agentId}`)
      .setAdminKey(operatorKey)
      .execute(client)
  ).getReceipt(client);

  return topicId!.toString();
}

// Writes every approve/block decision permanently to the agent's HCS topic
export async function logToHCS(
  agentId: string,
  service: string,
  endpoint: string,
  decision: "approved" | "blocked",
  reason?: string
): Promise<string | null> {
  try {
    const client = getHederaClient();

    // Fetch the agent's audit topic from DB (cached after first call)
    const { db } = await import("../db/client");
    const result = await db.query(
      "SELECT hcs_audit_topic_id FROM agents WHERE id = $1",
      [agentId]
    );
    const topicId = result.rows[0]?.hcs_audit_topic_id;
    if (!topicId) return null;

    const message = JSON.stringify({
      agent_id: agentId,
      service,
      endpoint,
      decision,
      reason: reason ?? null,
      ts: new Date().toISOString(),
    });

    const response = await new TopicMessageSubmitTransaction()
      .setTopicId(topicId)
      .setMessage(message)
      .execute(client);

    const receipt = await response.getReceipt(client);

    // Return the transaction ID — this becomes the HashScan proof link
    return response.transactionId.toString();
  } catch (err) {
    console.error("HCS log failed (non-fatal):", err);
    return null;
  }
}
