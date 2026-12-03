import { z } from "zod";

import { type FileStore } from "../../storage/file-store.ts";
import { type StorageConflictError, StorageError } from "../result/errors.ts";
import { fromThrowable, ok, type Result } from "../result/result.ts";
import { type ScopedPath } from "../scope/scope-path.ts";

interface SessionRecord {
  context?: string | undefined;
  state: Record<string, Record<string, unknown>>;
}

export interface SessionRecordStore {
  read(): Promise<Result<SessionRecord, StorageError>>;
  update(
    change: (record: SessionRecord) => SessionRecord,
  ): Promise<Result<SessionRecord, StorageError | StorageConflictError>>;
}

const sessionRecordSchema: z.ZodType<SessionRecord, unknown> = z.object({
  context: z.string().optional(),
  state: z.record(z.string(), z.record(z.string(), z.unknown())),
});

const attempts = 3;

export const sessionRecord = (
  files: FileStore,
  path: ScopedPath,
): SessionRecordStore => {
  const load = async (): Promise<
    Result<{ record: SessionRecord; etag?: string }, StorageError>
  > => {
    const stored = await files.read(path);
    if (!stored.ok) return stored;
    if (stored.value === null) return ok({ record: { state: {} } });
    const { text, etag } = stored.value;
    const parsed = fromThrowable(
      () => sessionRecordSchema.parse(JSON.parse(text)),
      (cause) =>
        new StorageError(
          `The session record ${path} is corrupt, so bettermemory will not read or overwrite it. Fix or delete the file.`,
          { cause },
        ),
    );
    if (!parsed.ok) return parsed;
    return ok({ record: parsed.value, etag });
  };
  const update = async (
    change: (record: SessionRecord) => SessionRecord,
    attemptsLeft: number,
  ): Promise<Result<SessionRecord, StorageError | StorageConflictError>> => {
    const loaded = await load();
    if (!loaded.ok) return loaded;
    const { record, etag } = loaded.value;
    const next = change(record);
    if (next === record) return ok(record);
    const written = await files.write(
      path,
      JSON.stringify(next),
      etag === undefined ? { ifNoneMatch: "*" } : { ifMatch: etag },
    );
    if (
      !written.ok &&
      written.error._tag === "StorageConflictError" &&
      attemptsLeft > 1
    )
      return update(change, attemptsLeft - 1);
    if (!written.ok) return written;
    return ok(next);
  };
  const queue: { last: Promise<void> } = { last: Promise.resolve() };
  return {
    read: async () => {
      const loaded = await load();
      if (!loaded.ok) return loaded;
      return ok(loaded.value.record);
    },
    update: (change) => {
      const updated = queue.last.then(() => update(change, attempts));
      queue.last = updated.then(
        () => undefined,
        () => undefined,
      );
      return updated;
    },
  };
};
