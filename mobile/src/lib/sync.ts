import { getPendingOutbox, removeOutboxItem, updateOutboxAttempt } from "../db/index.js";
import { apiFetch, ApiError } from "./api.js";
import { log } from "./logger.js";

let isSyncing = false;

export async function flushOutbox(): Promise<{ processed: number; succeeded: number; failed: number }> {
  if (isSyncing) {
    return { processed: 0, succeeded: 0, failed: 0 };
  }

  isSyncing = true;
  let succeeded = 0;
  let failed = 0;

  try {
    const items = await getPendingOutbox();
    if (items.length === 0) {
      isSyncing = false;
      return { processed: 0, succeeded: 0, failed: 0 };
    }

    log.info(`Flushing outbox: ${items.length} items`);

    for (const item of items) {
      try {
        if (item.kind === "policy_batch") {
          const payload = JSON.parse(item.payloadJson);
          await apiFetch("/api/policies/batch", {
            method: "POST",
            body: JSON.stringify(payload),
            idempotent: true,
          });
          await removeOutboxItem(item.id);
          succeeded++;
        }
      } catch (err: unknown) {
        failed++;
        const errorMessage = err instanceof Error ? err.message : "Sync error";
        log.warn(`Outbox item ${item.id} sync failed: ${errorMessage}`);

        // If duplicate vehicle or unprocessable error, don't retry forever
        if (err instanceof ApiError && (err.statusCode === 409 || err.statusCode === 422)) {
          await updateOutboxAttempt(item.id, item.attempts + 1, `${err.code}: ${err.message}`);
        } else {
          await updateOutboxAttempt(item.id, item.attempts + 1, errorMessage);
        }
      }
    }

    return { processed: items.length, succeeded, failed };
  } catch (err) {
    log.error("Error during outbox flush", err);
    return { processed: 0, succeeded, failed };
  } finally {
    isSyncing = false;
  }
}
