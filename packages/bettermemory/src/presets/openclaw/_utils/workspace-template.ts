export const workspaceTemplate = (raw: string): string =>
  raw.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "").trimStart();
