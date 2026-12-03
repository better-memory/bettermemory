---
"@bettermemory/core": minor
---

Add `drizzleStorage(db, { dialect: "pg" | "sqlite" })` (`@bettermemory/core/drizzle`) and `prismaStorage(prisma, { dialect: "postgresql" | "sqlite" })` (`@bettermemory/core/prisma`). Both run the `sqlite()` and `postgres()` SQL through the ORM client (Drizzle's `execute`, `all`, `run` and `transaction`; Prisma's `$queryRawUnsafe`, `$executeRawUnsafe` and `$transaction`), so compare-and-swap, BM25, fuzzy and vector search and the reported capabilities are the same. Neither creates tables: add `bettermemory generate --orm drizzle|prisma [--dialect] [--out]`, which writes a `bettermemory-schema.ts` of Drizzle tables or appends models to `schema.prisma` (printing them when the file is missing), plus `bettermemory-migration.sql` with the FTS5 tables and search indexes the ORM does not model, so you migrate with your own tool. On SQLite, Prisma needs the FTS5 tables listed under `tables.external` in `prisma.config.ts`; `generate` prints the line.
