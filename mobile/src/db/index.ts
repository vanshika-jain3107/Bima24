import * as SQLite from "expo-sqlite";

let dbInstance: SQLite.SQLiteDatabase | null = null;

export function getDatabase(): SQLite.SQLiteDatabase {
  if (!dbInstance) {
    dbInstance = SQLite.openDatabaseSync("bima24.db");
    // Ensure tables exist
    dbInstance.execSync(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS outbox (
        id TEXT PRIMARY KEY,
        kind TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0,
        last_error TEXT
      );

      CREATE TABLE IF NOT EXISTS drafts (
        id TEXT PRIMARY KEY,
        payload_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);
  }
  return dbInstance;
}

export interface OutboxItem {
  id: string;
  kind: string;
  payloadJson: string;
  createdAt: string;
  attempts: number;
  lastError: string | null;
}

export async function addToOutbox(id: string, kind: string, payload: unknown): Promise<void> {
  const db = getDatabase();
  const now = new Date().toISOString();
  await db.runAsync(
    "INSERT INTO outbox (id, kind, payload_json, created_at, attempts) VALUES (?, ?, ?, ?, 0)",
    [id, kind, JSON.stringify(payload), now]
  );
}

export async function getPendingOutbox(): Promise<OutboxItem[]> {
  const db = getDatabase();
  const rows = await db.getAllAsync<{
    id: string;
    kind: string;
    payload_json: string;
    created_at: string;
    attempts: number;
    last_error: string | null;
  }>("SELECT * FROM outbox ORDER BY created_at ASC");

  return rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    payloadJson: r.payload_json,
    createdAt: r.created_at,
    attempts: r.attempts,
    lastError: r.last_error,
  }));
}

export async function removeOutboxItem(id: string): Promise<void> {
  const db = getDatabase();
  await db.runAsync("DELETE FROM outbox WHERE id = ?", [id]);
}

export async function updateOutboxAttempt(id: string, attempts: number, error: string): Promise<void> {
  const db = getDatabase();
  await db.runAsync("UPDATE outbox SET attempts = ?, last_error = ? WHERE id = ?", [
    attempts,
    error,
    id,
  ]);
}
