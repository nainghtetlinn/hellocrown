import type { ObjectStorage } from "./types";

export async function deleteStorageObjectsBestEffort(
  storage: ObjectStorage,
  keys: readonly string[],
  context: string,
): Promise<void> {
  const uniqueKeys = Array.from(new Set(keys.filter((key) => key.length > 0)));
  if (uniqueKeys.length === 0) return;

  const results = await Promise.allSettled(
    uniqueKeys.map((key) => storage.delete(key)),
  );

  for (let index = 0; index < results.length; index += 1) {
    const result = results[index];
    if (result.status === "rejected") {
      console.error(
        `Best-effort storage cleanup failed (${context}, key=${uniqueKeys[index]}):`,
        result.reason,
      );
    }
  }
}
