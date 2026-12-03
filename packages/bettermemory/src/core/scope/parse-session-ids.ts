import { z } from "zod";

import { InvalidInputError } from "../result/errors.ts";
import { err, ok, type Result } from "../result/result.ts";

export type SessionId = string & z.core.$brand<"SessionId">;
export type UserId = string & z.core.$brand<"UserId">;
export type GroupId = string & z.core.$brand<"GroupId">;
export interface SessionIds {
  sessionId: SessionId;
  userId?: UserId | undefined;
  groupId?: GroupId | undefined;
}

const idSchema = z
  .string()
  .min(
    1,
    "must not be empty. Any other string is allowed: bettermemory encodes ids before putting them in a storage path.",
  );

const sessionIdsSchema: z.ZodType<SessionIds, unknown> = z.object({
  sessionId: idSchema.brand<"SessionId">(),
  userId: idSchema.brand<"UserId">().optional(),
  groupId: idSchema.brand<"GroupId">().optional(),
});

export const parseSessionIds = (
  input: unknown,
): Result<SessionIds, InvalidInputError> => {
  const parsed = sessionIdsSchema.safeParse(input);
  if (!parsed.success)
    return err(new InvalidInputError(z.prettifyError(parsed.error)));
  return ok(parsed.data);
};
