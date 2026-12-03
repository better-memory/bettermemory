export const toolReferences: ReadonlyArray<readonly [string, string]> = [
  [
    "Read startup files again only when:",
    "Read startup files again (`memory_get`) only when:",
  ],
  [
    "holds raw logs; create `memory/` if needed.",
    "holds raw logs; add to it with `memory_append`.",
  ],
  [
    "Read, edit, and update it freely in main sessions.",
    "Read (`memory_get`), edit, and update (`update_memory`) it freely in main sessions.",
  ],
  [
    "Before writing memory files, read them first.",
    "Before writing memory files, read them first (`memory_get`).",
  ],
  [
    'Asked to "remember this": update the daily note or relevant file.',
    'Asked to "remember this": update the daily note (`memory_append`) or relevant file (`update_user`, `update_memory`).',
  ],
];
