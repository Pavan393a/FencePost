/**
 * DATABASE CLIENT
 * Atom: one SQLite file, one connection, used synchronously everywhere.
 * better-sqlite3 is synchronous by design — reads return values, not Promises.
 * This is correct for a middleware chain where latency must be deterministic.
 */
import Database from "better-sqlite3";
import path from "path";

const dbPath = process.env.DB_PATH ?? path.resolve("fencepost.db");
export const db = new Database(dbPath);

// WAL mode: concurrent reads don't block writes.
db.pragma("journal_mode = WAL");
// Foreign key enforcement
db.pragma("foreign_keys = ON");
