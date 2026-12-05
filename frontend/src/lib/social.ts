import { userRole, type AuthUser } from "./auth";

export const GROUP_ROLES = ["owner", "admin", "member"] as const;
export type GroupRole = (typeof GROUP_ROLES)[number];

export const REACTION_KEYS = ["like", "love", "haha", "wow", "sad"] as const;
export type ReactionKey = (typeof REACTION_KEYS)[number];

export const REACTION_META: Record<
  ReactionKey,
  { emoji: string; label: string }
> = {
  like: { emoji: "👍", label: "Like" },
  love: { emoji: "❤️", label: "Love" },
  haha: { emoji: "😆", label: "Haha" },
  wow: { emoji: "😮", label: "Wow" },
  sad: { emoji: "😢", label: "Sad" },
};

export type ReactionCounts = Partial<Record<ReactionKey, number>>;
export type CommentReactionCounts = ReactionCounts;

export const MAX_IMAGES_PER_POST = 4;
export const MAX_POST_IMAGE_BYTES = 10 * 1024 * 1024;
export const ACCEPTED_POST_IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
] as const;
export const ACCEPTED_POST_IMAGE_ACCEPT =
  "image/jpeg,image/png,image/webp,image/heic";

export type PostImageUrls = {
  thumb: string;
  medium: string;
  large: string;
};

export type PostImage = {
  id: string;
  urls: PostImageUrls;
  width: number;
  height: number;
  display_order: number;
};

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
  reactions: ReactionCounts;
  my_reaction: ReactionKey | null;
  images: PostImage[];
  preview_comments?: SocialComment[];
  created_at: string;
  updated_at: string;
};

export type SocialComment = {
  id: string;
  post_id: string;
  author: SocialAuthor;
  body: string;
  reactions: ReactionCounts;
  my_reaction: ReactionKey | null;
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

export const SOCIAL_ERROR_MESSAGES: Record<string, string> = {
  image_file_required: "Please choose an image file to upload.",
  invalid_multipart: "The upload request could not be processed. Please try again.",
  image_limit: `A post can have at most ${MAX_IMAGES_PER_POST} images.`,
  image_too_large: "Image is too large. Maximum size is 10 MB.",
  unsupported_image_type:
    "Unsupported image type. Please upload a JPEG, PNG, WebP, or HEIC image.",
  image_not_found: "That photo was not found or has already been removed.",
  invalid_image_order:
    "Could not reorder photos because the photo list changed. Refresh and try again.",
};

export function socialErrorText(
  error: unknown,
  fallback = "Something went wrong. Please try again.",
): string {
  if (isSocialApiError(error)) {
    const mapped = SOCIAL_ERROR_MESSAGES[error.code];
    if (mapped) return mapped;
  }
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }
  return fallback;
}

export type SocialInteractionKind = "post_reaction" | "comment_reaction" | "image";

export function socialInteractionErrorText(
  error: unknown,
  kind: SocialInteractionKind,
  fallback = "Something went wrong. Please try again.",
): string {
  if (isSocialApiError(error)) {
    const mapped = SOCIAL_ERROR_MESSAGES[error.code];
    if (mapped) return mapped;
  }
  const status = socialErrorStatus(error);
  if (status === 401) {
    return "Your session has expired. Please sign in again.";
  }
  if (status === 403) {
    if (kind === "post_reaction") return "Join this group to react to posts.";
    if (kind === "comment_reaction") return "Join this group to react to comments.";
    return "Only the post author can manage photos on this post while a member of the group.";
  }
  if (status === 404) {
    if (kind === "post_reaction") return "This post could not be found.";
    if (kind === "comment_reaction") return "This comment could not be found.";
    return "This post or photo could not be found.";
  }
  if (status === 400) {
    if (kind === "post_reaction" || kind === "comment_reaction") {
      return "That reaction is not supported.";
    }
    if (kind === "image") return "Invalid image upload request. Please try again.";
  }
  if (status === 409 && kind === "image") {
    return SOCIAL_ERROR_MESSAGES.image_limit;
  }
  if (status === 413 && kind === "image") {
    return SOCIAL_ERROR_MESSAGES.image_too_large;
  }
  if (status === 415 && kind === "image") {
    return SOCIAL_ERROR_MESSAGES.unsupported_image_type;
  }
  return socialErrorText(error, fallback);
}

const ACCEPTED_MIME_SET = new Set<string>([
  ...ACCEPTED_POST_IMAGE_TYPES,
  "image/heif",
]);

function isSupportedImageFile(file: File): boolean {
  const mime = file.type.trim().toLowerCase();
  if (mime) {
    return ACCEPTED_MIME_SET.has(mime);
  }
  return /\.(jpe?g|png|webp|heic|heif)$/i.test(file.name);
}

export function validatePostImageFile(file: File): string | null {
  if (!isSupportedImageFile(file)) {
    return `${file.name}: ${SOCIAL_ERROR_MESSAGES.unsupported_image_type}`;
  }
  if (file.size > MAX_POST_IMAGE_BYTES) {
    return `${file.name}: ${SOCIAL_ERROR_MESSAGES.image_too_large}`;
  }
  return null;
}

export function validatePostImageFiles(
  files: readonly File[],
  existingCount: number,
): { accepted: File[]; errors: string[] } {
  const accepted: File[] = [];
  const errors: string[] = [];
  let limitReported = false;

  for (const file of files) {
    const fileError = validatePostImageFile(file);
    if (fileError) {
      errors.push(fileError);
      continue;
    }
    if (existingCount + accepted.length >= MAX_IMAGES_PER_POST) {
      if (!limitReported) {
        errors.push(SOCIAL_ERROR_MESSAGES.image_limit);
        limitReported = true;
      }
      continue;
    }
    accepted.push(file);
  }

  return { accepted, errors };
}

export function applyOptimisticReaction(
  reactions: ReactionCounts,
  previous: ReactionKey | null,
  next: ReactionKey | null,
): ReactionCounts {
  if (previous === next) return { ...reactions };
  const updated: ReactionCounts = { ...reactions };
  if (previous !== null) {
    const currentCount = updated[previous] ?? 0;
    if (currentCount <= 1) {
      delete updated[previous];
    } else {
      updated[previous] = currentCount - 1;
    }
  }
  if (next !== null) {
    updated[next] = (updated[next] ?? 0) + 1;
  }
  return updated;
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

function isPositiveInt(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

export function isReactionKey(value: unknown): value is ReactionKey {
  return (
    typeof value === "string" &&
    (REACTION_KEYS as readonly string[]).includes(value)
  );
}

export function isReactionCounts(value: unknown): value is ReactionCounts {
  if (!isRecord(value) || Array.isArray(value)) return false;
  return Object.entries(value).every(
    ([key, count]) => isReactionKey(key) && isPositiveInt(count),
  );
}

export const isCommentReactionCounts = isReactionCounts;

export function isPostImage(value: unknown): value is PostImage {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    isRecord(value.urls) &&
    typeof value.urls.thumb === "string" &&
    typeof value.urls.medium === "string" &&
    typeof value.urls.large === "string" &&
    isPositiveInt(value.width) &&
    isPositiveInt(value.height) &&
    isNonNegativeInt(value.display_order)
  );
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
    isReactionCounts(value.reactions) &&
    (value.my_reaction === null || isReactionKey(value.my_reaction)) &&
    Array.isArray(value.images) &&
    value.images.every(isPostImage) &&
    (value.preview_comments === undefined ||
      (Array.isArray(value.preview_comments) &&
        value.preview_comments.every(isSocialComment))) &&
    typeof value.created_at === "string" &&
    typeof value.updated_at === "string"
  );
}

export function getPostPreviewComments(post: SocialPost): SocialComment[] {
  return post.preview_comments ?? [];
}

export function totalReactionCount(reactions: ReactionCounts): number {
  let total = 0;
  for (const key of REACTION_KEYS) {
    total += reactions[key] ?? 0;
  }
  return total;
}

export function authorInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[parts.length - 1][0] ?? ""}`.toUpperCase();
}

export function isSocialComment(value: unknown): value is SocialComment {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.post_id === "string" &&
    isSocialAuthor(value.author) &&
    typeof value.body === "string" &&
    isReactionCounts(value.reactions) &&
    (value.my_reaction === null || isReactionKey(value.my_reaction)) &&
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
