import { type Migration } from "../create-migrator.ts";

export const sqliteMigrations: Migration[] = [
  {
    version: 1,
    name: "initial",
    statements: [
      "CREATE TABLE IF NOT EXISTS bettermemory_files (path TEXT PRIMARY KEY, text TEXT NOT NULL, etag TEXT NOT NULL)",
      "CREATE TABLE IF NOT EXISTS bettermemory_messages (position INTEGER PRIMARY KEY AUTOINCREMENT, owner TEXT NOT NULL, session_id TEXT NOT NULL, id TEXT NOT NULL, role TEXT NOT NULL, text TEXT NOT NULL, at TEXT, UNIQUE (owner, session_id, id))",
      "CREATE TABLE IF NOT EXISTS bettermemory_index_entries (rowid INTEGER PRIMARY KEY, collection TEXT NOT NULL, id TEXT NOT NULL, keys TEXT NOT NULL, vector BLOB, UNIQUE (collection, id))",
      "CREATE VIRTUAL TABLE IF NOT EXISTS bettermemory_index_terms USING fts5(terms, content='', contentless_delete=1, tokenize='porter unicode61 remove_diacritics 2')",
      "CREATE VIRTUAL TABLE IF NOT EXISTS bettermemory_index_trigrams USING fts5(terms, content='', contentless_delete=1, tokenize='trigram')",
    ],
  },
];
