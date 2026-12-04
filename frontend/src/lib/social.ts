import { userRole, type AuthUser } from "./auth";

export const GROUP_ROLES = ["owner", "admin", "member"] as const;
export type GroupRole = (typeof GROUP_ROLES)[number];

export type SocialGroup = {
  id: string;
  created_by: string | null;
  name: string;
  description: string | null;
  created_at: string;
  updated_at: string;
  member_count: number;
  my_role: GroupRole | null;
};

export type SocialMembership = {
  group_id: string;
  user_id: string;
  role: GroupRole;
  joined_at: string;
};

export type SocialMember = {
  user_id: string;
  name: string;
  role: GroupRole;
  joined_at: string;
};

export type SocialAuthor = {
  id: string;
  name: string;
};

export type SocialPost = {
  id: string;
  group_id: string | null;
  author: SocialAuthor;
  title: string | null;
  body: string;
  comment_count: number;
  created_at: string;
  updated_at: string;
};

export type SocialComment = {
  id: string;
  post_id: string;
  author: SocialAuthor;
  body: string;
  created_at: string;
  updated_at: string;
};

export type SocialPage<T> = {
  items: T[];
  page: number;
  page_size: number;
  total: number;
};

export type SocialCursorPage<T> = {
  items: T[];
  next_cursor: string | null;
};

export type RealtimeFanoutStatus = {
  fanout: "ready" | "degraded";
};

export class SocialApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status: number, code = "error") {
    super(message);
    this.name = "SocialApiError";
    this.status = status;
    this.code = code;
  }
}

export function isSocialApiError(error: unknown): error is SocialApiError {
  return error instanceof SocialApiError;
}

export function socialErrorStatus(error: unknown): number | null {
  if (isSocialApiError(error)) return error.status;
  if (typeof error === "object" && error !== null && "status" in error && typeof error.status === "number") {
    return error.status;
  }
  return null;
}

export function socialErrorText(
  error: unknown,
  fallback = "Something went wrong. Please try again.",
): string {
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }
  return fallback;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

function isNonNegativeInt(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

export function isGroupRole(value: unknown): value is GroupRole {
  return value === "owner" || value === "admin" || value === "member";
}

export function isSocialAuthor(value: unknown): value is SocialAuthor {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.name === "string"
  );
}

export function isSocialGroup(value: unknown): value is SocialGroup {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    isNullableString(value.created_by) &&
    typeof value.name === "string" &&
    isNullableString(value.description) &&
    typeof value.created_at === "string" &&
    typeof value.updated_at === "string" &&
    isNonNegativeInt(value.member_count) &&
    (value.my_role === null || isGroupRole(value.my_role))
  );
}

export function isSocialMembership(value: unknown): value is SocialMembership {
  return (
    isRecord(value) &&
    typeof value.group_id === "string" &&
    typeof value.user_id === "string" &&
    isGroupRole(value.role) &&
    typeof value.joined_at === "string"
  );
}

export function isSocialMember(value: unknown): value is SocialMember {
  return (
    isRecord(value) &&
    typeof value.user_id === "string" &&
    typeof value.name === "string" &&
    isGroupRole(value.role) &&
    typeof value.joined_at === "string"
  );
}

export function isSocialPost(value: unknown): value is SocialPost {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    isNullableString(value.group_id) &&
    isSocialAuthor(value.author) &&
    isNullableString(value.title) &&
    typeof value.body === "string" &&
    isNonNegativeInt(value.comment_count) &&
    typeof value.created_at === "string" &&
    typeof value.updated_at === "string"
  );
}

export function isSocialComment(value: unknown): value is SocialComment {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.post_id === "string" &&
    isSocialAuthor(value.author) &&
    typeof value.body === "string" &&
    typeof value.created_at === "string" &&
    typeof value.updated_at === "string"
  );
}

export function isPlatformAdmin(user: AuthUser | null | undefined): boolean {
  return userRole(user) === "admin";
}

export function canEditGroup(myRole: GroupRole | null): boolean {
  return myRole === "owner" || myRole === "admin";
}

export function canDeleteGroup(myRole: GroupRole | null): boolean {
  return myRole === "owner";
}

export function canManageMemberRoles(myRole: GroupRole | null): boolean {
  return myRole === "owner";
}

export function canRemoveGroupMember(
  myRole: GroupRole | null,
  targetRole: GroupRole,
  isSelf: boolean,
): boolean {
  if (isSelf || targetRole === "owner") return false;
  return myRole === "owner" || (myRole === "admin" && targetRole === "member");
}

export function canTransferOwnership(
  myRole: GroupRole | null,
  targetRole: GroupRole,
  isSelf: boolean,
): boolean {
  return !isSelf && myRole === "owner" && targetRole !== "owner";
}

export function canLeaveGroup(myRole: GroupRole | null): boolean {
  return myRole === "member" || myRole === "admin";
}

export function canPostInGroup(myRole: GroupRole | null): boolean {
  return myRole !== null;
}

export function canCommentOnPost(
  groupId: string | null,
  myGroupRole: GroupRole | null | undefined,
): boolean {
  if (groupId === null) return true;
  return myGroupRole !== null && myGroupRole !== undefined;
}

export function canEditPost(
  user: AuthUser | null | undefined,
  post: SocialPost,
  myGroupRole?: GroupRole | null,
): boolean {
  if (!user || post.author.id !== user.id) return false;
  if (post.group_id === null) return true;
  // When group membership hasn't been loaded for this view (undefined), allow author to attempt;
  // the backend enforces current group membership and returns 403 if they left.
  return myGroupRole !== null;
}

export function canDeletePost(
  user: AuthUser | null | undefined,
  post: SocialPost,
  myGroupRole?: GroupRole | null,
): boolean {
  if (!user) return false;
  if (post.author.id === user.id || isPlatformAdmin(user)) return true;
  return (
    post.group_id !== null &&
    (myGroupRole === "owner" || myGroupRole === "admin")
  );
}

export function canEditComment(
  user: AuthUser | null | undefined,
  comment: SocialComment,
  groupId: string | null,
  myGroupRole?: GroupRole | null,
): boolean {
  if (!user || comment.author.id !== user.id) return false;
  if (groupId === null) return true;
  return myGroupRole !== null;
}

export function canDeleteComment(
  user: AuthUser | null | undefined,
  comment: SocialComment,
  groupId: string | null,
  myGroupRole?: GroupRole | null,
): boolean {
  if (!user) return false;
  if (comment.author.id === user.id || isPlatformAdmin(user)) return true;
  return (
    groupId !== null &&
    (myGroupRole === "owner" || myGroupRole === "admin")
  );
}

export function formatSocialDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function roleLabel(role: GroupRole): string {
  switch (role) {
    case "owner":
      return "Owner";
    case "admin":
      return "Admin";
    case "member":
      return "Member";
  }
}
