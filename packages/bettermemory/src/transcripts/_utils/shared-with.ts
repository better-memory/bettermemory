import { type Visibility } from "../../core/define-plugin.ts";
import { type GroupId } from "../../core/scope/parse-session-ids.ts";

export interface SessionSharing {
  visibility: Visibility;
  groupId?: GroupId | undefined;
}

export const sharedWith = ({
  visibility,
  groupId,
}: SessionSharing): GroupId | null =>
  visibility === "shared" ? (groupId ?? null) : null;
