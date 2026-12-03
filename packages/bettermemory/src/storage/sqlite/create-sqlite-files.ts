import { z } from "zod";

import { StorageConflictError } from "../../core/result/errors.ts";
import { err, ok } from "../../core/result/result.ts";
import { parseRows } from "../_utils/parse-rows.ts";
import { type FileStore } from "../file-store.ts";
import { type SqliteConnection } from "./sqlite-connection.ts";

const storedSchema = z.object({ text: z.string(), etag: z.string() });
const etagSchema = z.object({ etag: z.string() });
const pathSchema = z.object({ path: z.string() });

export const createSqliteFiles = (sqlite: SqliteConnection): FileStore => ({
  capabilities: { append: true, compareAndSwap: true },
  read: async (path) => {
    const rows = await sqlite.query(
      "SELECT text, etag FROM bettermemory_files WHERE path = ?",
      [path],
    );
    if (!rows.ok) return rows;
    const stored = parseRows(storedSchema, rows.value);
    if (!stored.ok) return stored;
    return ok(stored.value[0] ?? null);
  },
  write: async (path, text, options = {}) => {
    const etag = crypto.randomUUID();
    const rows = await sqlite.query(
      options.ifMatch !== undefined
        ? "UPDATE bettermemory_files SET text = ?, etag = ? WHERE path = ? AND etag = ? RETURNING etag"
        : `INSERT INTO bettermemory_files (text, etag, path) VALUES (?, ?, ?) ON CONFLICT (path) ${options.ifNoneMatch === "*" ? "DO NOTHING" : "DO UPDATE SET text = excluded.text, etag = excluded.etag"} RETURNING etag`,
      [
        text,
        etag,
        path,
        ...(options.ifMatch === undefined ? [] : [options.ifMatch]),
      ],
    );
    if (!rows.ok) return rows;
    const written = parseRows(etagSchema, rows.value);
    if (!written.ok) return written;
    if (written.value.length === 0)
      return err(
        new StorageConflictError(
          `${path} changed since it was read. Read it again and retry.`,
        ),
      );
    return ok({ etag });
  },
  append: async (path, text) => {
    const rows = await sqlite.query(
      "INSERT INTO bettermemory_files (path, text, etag) VALUES (?, ?, ?) ON CONFLICT (path) DO UPDATE SET text = bettermemory_files.text || excluded.text, etag = excluded.etag",
      [path, text, crypto.randomUUID()],
    );
    if (!rows.ok) return rows;
    return ok(undefined);
  },
  delete: async (path) => {
    const rows = await sqlite.query(
      "DELETE FROM bettermemory_files WHERE path = ?",
      [path],
    );
    if (!rows.ok) return rows;
    return ok(undefined);
  },
  list: async (prefix) => {
    const rows = await sqlite.query(
      "SELECT path FROM bettermemory_files WHERE substr(path, 1, length(?)) = ? ORDER BY path",
      [prefix, prefix],
    );
    if (!rows.ok) return rows;
    const listed = parseRows(pathSchema, rows.value);
    if (!listed.ok) return listed;
    return ok(listed.value.map(({ path }) => path));
  },
});
