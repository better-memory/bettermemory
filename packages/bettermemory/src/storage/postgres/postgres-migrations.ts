import { type Migration } from "../create-migrator.ts";

export const postgresMigrations = ({
  pgSearch,
}: {
  pgSearch: boolean;
}): Migration[] => [
  {
    version: 1,
    name: "initial",
    statements: [
      "CREATE TABLE IF NOT EXISTS bettermemory_files (path text PRIMARY KEY, text text NOT NULL, etag text NOT NULL)",
      "CREATE TABLE IF NOT EXISTS bettermemory_messages (position bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, owner text NOT NULL, session_id text NOT NULL, id text NOT NULL, role text NOT NULL, text text NOT NULL, at text, UNIQUE (owner, session_id, id))",
      "CREATE TABLE IF NOT EXISTS bettermemory_index_entries (collection text NOT NULL, id text NOT NULL, keys jsonb NOT NULL, terms tsvector, trigrams text[], vector float8[], message_position bigint, file_path text, PRIMARY KEY (collection, id))",
      "CREATE INDEX IF NOT EXISTS bettermemory_index_entries_terms ON bettermemory_index_entries USING gin (terms)",
      "CREATE INDEX IF NOT EXISTS bettermemory_index_entries_trigrams ON bettermemory_index_entries USING gin (trigrams)",
      "CREATE INDEX IF NOT EXISTS bettermemory_index_entries_keys ON bettermemory_index_entries USING gin (keys jsonb_path_ops)",
    ],
  },
  ...(pgSearch
    ? [
        {
          version: 2,
          name: "bm25",
          statements: [
            "CREATE INDEX IF NOT EXISTS bettermemory_messages_bm25 ON bettermemory_messages USING bm25 (position, (text::pdb.simple('stemmer=english')))",
            "CREATE INDEX IF NOT EXISTS bettermemory_files_bm25 ON bettermemory_files USING bm25 (path, (text::pdb.simple('stemmer=english')))",
            "CREATE INDEX IF NOT EXISTS bettermemory_messages_text ON bettermemory_messages USING hash (text)",
            "CREATE INDEX IF NOT EXISTS bettermemory_files_text ON bettermemory_files USING hash (text)",
            "CREATE INDEX IF NOT EXISTS bettermemory_index_entries_message_position ON bettermemory_index_entries (message_position)",
            "CREATE INDEX IF NOT EXISTS bettermemory_index_entries_file_path ON bettermemory_index_entries (file_path)",
          ],
        },
      ]
    : []),
];
