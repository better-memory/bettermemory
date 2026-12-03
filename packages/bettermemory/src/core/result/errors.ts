/* oxlint-disable bettermemory/one-value-export-per-file -- the tagged errors are one closed set, read together */
export abstract class TaggedError extends Error {
  abstract readonly _tag: string;

  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = new.target.name;
  }
}

export class StorageError extends TaggedError {
  readonly _tag = "StorageError" as const;
}

export class StorageConflictError extends TaggedError {
  readonly _tag = "StorageConflictError" as const;
}

export class NotFoundError extends TaggedError {
  readonly _tag = "NotFoundError" as const;
}

export class InvalidInputError extends TaggedError {
  readonly _tag = "InvalidInputError" as const;
}

export class MemoryFullError extends TaggedError {
  readonly _tag = "MemoryFullError" as const;
}

export class MissingScopeIdError extends TaggedError {
  readonly _tag = "MissingScopeIdError" as const;
}

export class BetterMemoryConfigError extends TaggedError {
  readonly _tag = "BetterMemoryConfigError" as const;
}

export class PluginError extends TaggedError {
  readonly _tag = "PluginError" as const;
}
