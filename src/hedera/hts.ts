/**
 * HEDERA TOKEN SERVICE — AGENT IDENTITY
 * Atom: each registered agent = one NFT.
 *       NFT metadata = agent identity (id, name, owner, created_at).
 *       NFT burn = agent revocation. Permanent, verifiable on HashScan.
 *
 * DATA FLOW:
 *   App startup      → ensureNftCollection() → creates FPA token if not exists
 *   Agent register   → mintAgentNft()         → mints serial N, stores in SQLite
 *   Agent revoke     → burnAgentNft()          → burns serial N, record gone
 *
 * WHY NFT FOR IDENTITY:
 *   A row in SQLite can be deleted. An NFT burn is permanent and on-chain.
 *   Anyone can query: "what agents has this operator ever created?"
 *   The answer lives on Hedera, not in our database.
 */
import {
  TokenCreateTransaction,
  TokenMintTransaction,
  TokenBurnTransaction,
  TokenType,
  TokenSupplyType,
} from "@hiero-ledger/sdk";
import { getClient, getOperatorKey } from "./client";
import { db } from "../db/client";

const NFT_COLLECTION_KEY = "hts_agent_nft_token_id";

/** Returns the agent NFT collection token ID, creating it if needed */
export async function ensureNftCollection(): Promise<string> {
  const existing = db
    .prepare("SELECT value FROM hedera_config WHERE key = ?")
    .get(NFT_COLLECTION_KEY) as { value: string } | undefined;

  if (existing) return existing.value;

  const client = getClient();
  const operatorKey = getOperatorKey();

  const receipt = await (
    await new TokenCreateTransaction()
      .setTokenName("Fencepost Agent Identity")
      .setTokenSymbol("FPA")
      .setTokenType(TokenType.NonFungibleUnique)
      .setSupplyType(TokenSupplyType.Infinite)
      .setTreasuryAccountId(client.operatorAccountId!)
      .setSupplyKey(operatorKey)
      .setAdminKey(operatorKey)
      .execute(client)
  ).getReceipt(client);

  const tokenId = receipt.tokenId!.toString();
  db.prepare("INSERT INTO hedera_config (key, value) VALUES (?, ?)").run(
    NFT_COLLECTION_KEY,
    tokenId
  );
  console.log(`[HTS] Created FPA NFT collection: ${tokenId}`);
  return tokenId;
}

/**
 * Mints one NFT for a newly registered agent.
 * Metadata encodes agent identity — stored permanently on Hedera.
 * Returns the NFT serial number.
 */
export async function mintAgentNft(
  tokenId: string,
  agentId: string,
  agentName: string,
  owner: string
): Promise<number> {
  const client = getClient();

  // Hedera NFT metadata limit: 100 bytes
  // Format: "fp|<8-char-id>|<name-truncated>"
  const shortMeta = `fp|${agentId.slice(0, 8)}|${agentName.slice(0, 20)}`;
  const metadata = Buffer.from(shortMeta);

  const receipt = await (
    await new TokenMintTransaction()
      .setTokenId(tokenId)
      .addMetadata(metadata)
      .execute(client)
  ).getReceipt(client);

  return Number(receipt.serials[0]);
}

/**
 * Burns the agent's NFT on revocation.
 * After this, the serial is gone from the collection permanently.
 */
export async function burnAgentNft(
  tokenId: string,
  serial: number
): Promise<void> {
  const client = getClient();

  await (
    await new TokenBurnTransaction()
      .setTokenId(tokenId)
      .setSerials([serial])
      .execute(client)
  ).getReceipt(client);
}
