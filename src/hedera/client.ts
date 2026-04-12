/**
 * HEDERA CLIENT
 * Atom: one Client instance shared across the entire process.
 * Lazy-initialized on first use to allow .env to load first.
 */
import { Client, AccountId, PrivateKey } from "@hiero-ledger/sdk";

let _client: Client | null = null;
let _operatorKey: PrivateKey | null = null;

export function getClient(): Client {
  if (!_client) {
    const accountId = process.env.HEDERA_ACCOUNT_ID;
    const privateKey = process.env.HEDERA_PRIVATE_KEY;
    const network = process.env.HEDERA_NETWORK ?? "testnet";

    if (!accountId || !privateKey) {
      throw new Error("HEDERA_ACCOUNT_ID and HEDERA_PRIVATE_KEY must be set in .env");
    }

    _client = Client.forName(network).setOperator(
      AccountId.fromString(accountId),
      PrivateKey.fromStringECDSA(privateKey)
    );
  }
  return _client;
}

export function getOperatorKey(): PrivateKey {
  if (!_operatorKey) {
    _operatorKey = PrivateKey.fromStringECDSA(process.env.HEDERA_PRIVATE_KEY!);
  }
  return _operatorKey;
}
