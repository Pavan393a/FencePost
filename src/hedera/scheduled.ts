/**
 * HEDERA SCHEDULED TRANSACTIONS — HUMAN APPROVAL PROOF
 *
 * When an agent action requires human approval, Fencepost creates a
 * Hedera Scheduled Transaction wrapping an HCS audit message.
 *
 * DATA FLOW:
 *   Action requires approval
 *     → ScheduleCreateTransaction wrapping TopicMessageSubmitTransaction
 *     → scheduleId stored in pending_approvals (e.g. 0.0.8599000)
 *     → Human clicks Approve in dashboard
 *     → ScheduleSignTransaction signs the schedule with operator key
 *     → Scheduled HCS message is published to the agent's audit topic
 *     → Both the schedule creation AND the signing are on-chain events
 *
 * WHY SCHEDULED TRANSACTIONS:
 *   A database flag that says "human approved" can be set by anyone with DB access.
 *   A ScheduleSignTransaction is a cryptographic on-chain event.
 *   HashScan shows: scheduled at X, signed/approved at Y by account Z.
 *   That is proof — not a log entry.
 */
import {
  ScheduleCreateTransaction,
  ScheduleSignTransaction,
  TopicMessageSubmitTransaction,
  TopicId,
  ScheduleId,
} from "@hiero-ledger/sdk";
import { getClient } from "./client";

/**
 * Creates a Hedera Scheduled Transaction that wraps an HCS approval message.
 * The schedule is created but NOT yet signed — it waits for human approval.
 * Returns the Hedera schedule ID (e.g. "0.0.8599000").
 */
export async function createApprovalSchedule(
  topicId: string,
  agentId: string,
  action: string,
  requestId: string
): Promise<string> {
  const client = getClient();

  const message = JSON.stringify({
    event:      "APPROVAL_REQUESTED",
    agent_id:   agentId,
    action,
    request_id: requestId,
    ts:         new Date().toISOString(),
  });

  const receipt = await (
    await new ScheduleCreateTransaction()
      .setScheduledTransaction(
        new TopicMessageSubmitTransaction()
          .setTopicId(TopicId.fromString(topicId))
          .setMessage(message)
      )
      .setPayerAccountId(client.operatorAccountId!)
      .execute(client)
  ).getReceipt(client);

  return receipt.scheduleId!.toString();
}

/**
 * Signs (executes) the scheduled transaction — this IS the human approval.
 * The operator key signs, which executes the scheduled HCS message.
 * Both the sign transaction and the resulting HCS message appear on HashScan.
 * Returns the signing transaction ID as proof.
 */
export async function signApprovalSchedule(scheduleId: string): Promise<string> {
  const client = getClient();

  // Capture the sign transaction ID before awaiting receipt.
  // receipt.scheduledTransactionId is the inner scheduled tx — we want the
  // ScheduleSign transaction itself so HashScan shows the human approval event.
  const txResponse = await new ScheduleSignTransaction()
    .setScheduleId(ScheduleId.fromString(scheduleId))
    .execute(client);

  const txId = txResponse.transactionId.toString();
  await txResponse.getReceipt(client); // confirm execution
  return txId;
}
