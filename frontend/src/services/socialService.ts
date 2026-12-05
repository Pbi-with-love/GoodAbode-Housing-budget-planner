import type { AuthSession } from "../lib/auth";
import { readErrorMessage } from "../lib/housing";
import {
  isPostImage,
  isSocialComment,
  isSocialGroup,
  isSocialMember,
  isSocialMembership,
  isSocialPost,
  SocialApiError,
  type PostImage,
  type ReactionKey,
  type RealtimeFanoutStatus,
  type SocialComment,
  type SocialCursorPage,
  type SocialGroup,
  type SocialMember,
  type SocialMembership,
  type SocialPage,
  type SocialPost,
} from "../lib/social";
import { authenticatedFetch } from "./authService";

export type GroupListQuery = {
  page?: number;
  page_size?: number;
  q?: string;
};

export type MemberListQuery = {
  page?: number;
  page_size?: number;
};

export type PostFeedQuery = {
  before?: string;
  limit?: number;
};

export type CommentListQuery = {
  after?: string;
  limit?: number;
};

export type CreateGroupInput = {
  name: string;
  description?: string | null;
};

export type UpdateGroupInput = {
  name?: string;
  description?: string | null;
};

export type CreatePostInput = {
  body: string;
  title?: string | null;
  group_id?: string | null;
};

export type UpdatePostInput = {
  body?: string;
  title?: string | null;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function readErrorCode(value: unknown): string {
  if (isRecord(value) && typeof value.code === "string" && value.code) {
    return value.code;
  }
  return "error";
}

function invalidResponse(label: string): never {
  throw new SocialApiError(
    `The server returned invalid ${label} data.`,
    502,
    "invalid_response",
  );
}

async function requestJson(
  session: AuthSession,
  url: string,
  init: RequestInit = {},
): Promise<unknown> {
  const response = await authenticatedFetch(session, url, init);
  if (response.status === 204) {
    return null;
  }
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    throw new SocialApiError(
      readErrorMessage(body),
      response.status,
      readErrorCode(body),
    );
  }
  return body;
}

function jsonInit(method: "POST" | "PATCH" | "PUT", body: unknown): RequestInit {
  return {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  };
}

function buildQuery(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") {
      search.set(key, String(value));
    }
  }
  const encoded = search.toString();
  return encoded ? `?${encoded}` : "";
}

function parsePage<T>(
  value: unknown,
  guard: (item: unknown) => item is T,
  label: string,
): SocialPage<T> {
  if (
    !isRecord(value) ||
    !Array.isArray(value.items) ||
    !value.items.every(guard) ||
    typeof value.page !== "number" ||
    typeof value.page_size !== "number" ||
    typeof value.total !== "number"
  ) {
    return invalidResponse(label);
  }
  return value as SocialPage<T>;
}

function parseCursorPage<T>(
  value: unknown,
  guard: (item: unknown) => item is T,
  label: string,
): SocialCursorPage<T> {
  if (
    !isRecord(value) ||
    !Array.isArray(value.items) ||
    !value.items.every(guard) ||
    (value.next_cursor !== null && typeof value.next_cursor !== "string")
  ) {
    return invalidResponse(label);
  }
  return value as SocialCursorPage<T>;
}

export async function getRealtimeStatus(
  session: AuthSession,
  signal?: AbortSignal,
): Promise<RealtimeFanoutStatus> {
  const body = await requestJson(session, "/api/social/realtime/status", {
    signal,
  });
  if (
    !isRecord(body) ||
    (body.fanout !== "ready" && body.fanout !== "degraded")
  ) {
    return invalidResponse("realtime status");
  }
  return { fanout: body.fanout };
}

export async function listGroups(
  session: AuthSession,
  query: GroupListQuery = {},
  signal?: AbortSignal,
): Promise<SocialPage<SocialGroup>> {
  const qs = buildQuery({
    page: query.page,
    page_size: query.page_size,
    q: query.q?.trim() || undefined,
  });
  const body = await requestJson(session, `/api/groups${qs}`, { signal });
  return parsePage(body, isSocialGroup, "group list");
}

export async function listMyGroups(
  session: AuthSession,
  query: GroupListQuery = {},
  signal?: AbortSignal,
): Promise<SocialPage<SocialGroup>> {
  const qs = buildQuery({
    page: query.page,
    page_size: query.page_size,
    q: query.q?.trim() || undefined,
  });
  const body = await requestJson(session, `/api/me/groups${qs}`, { signal });
  return parsePage(body, isSocialGroup, "my groups");
}

export async function createGroup(
  session: AuthSession,
  input: CreateGroupInput,
): Promise<SocialGroup> {
  const payload: CreateGroupInput = {
    name: input.name,
    ...(input.description !== undefined ? { description: input.description } : {}),
  };
  const body = await requestJson(session, "/api/groups", jsonInit("POST", payload));
  return isSocialGroup(body) ? body : invalidResponse("group");
}

export async function getGroup(
  session: AuthSession,
  groupId: string,
  signal?: AbortSignal,
): Promise<SocialGroup> {
  const body = await requestJson(
    session,
    `/api/groups/${encodeURIComponent(groupId)}`,
    { signal },
  );
  return isSocialGroup(body) ? body : invalidResponse("group");
}

export async function updateGroup(
  session: AuthSession,
  groupId: string,
  patch: UpdateGroupInput,
): Promise<SocialGroup> {
  const payload: UpdateGroupInput = {
    ...(patch.name !== undefined ? { name: patch.name } : {}),
    ...(patch.description !== undefined ? { description: patch.description } : {}),
  };
  if (Object.keys(payload).length === 0) {
    throw new SocialApiError("Provide at least one field to update.", 400, "empty_patch");
  }
  const body = await requestJson(
    session,
    `/api/groups/${encodeURIComponent(groupId)}`,
    jsonInit("PATCH", payload),
  );
  return isSocialGroup(body) ? body : invalidResponse("group");
}

export async function deleteGroup(
  session: AuthSession,
  groupId: string,
): Promise<void> {
  await requestJson(session, `/api/groups/${encodeURIComponent(groupId)}`, {
    method: "DELETE",
  });
}

export async function listGroupMembers(
  session: AuthSession,
  groupId: string,
  query: MemberListQuery = {},
  signal?: AbortSignal,
): Promise<SocialPage<SocialMember>> {
  const qs = buildQuery({ page: query.page, page_size: query.page_size });
  const body = await requestJson(
    session,
    `/api/groups/${encodeURIComponent(groupId)}/members${qs}`,
    { signal },
  );
  return parsePage(body, isSocialMember, "member list");
}

export async function joinGroup(
  session: AuthSession,
  groupId: string,
): Promise<SocialMembership> {
  const body = await requestJson(
    session,
    `/api/groups/${encodeURIComponent(groupId)}/members/me`,
    { method: "PUT" },
  );
  return isSocialMembership(body) ? body : invalidResponse("membership");
}

export async function leaveGroup(
  session: AuthSession,
  groupId: string,
): Promise<void> {
  await requestJson(
    session,
    `/api/groups/${encodeURIComponent(groupId)}/members/me`,
    { method: "DELETE" },
  );
}

export async function updateGroupMemberRole(
  session: AuthSession,
  groupId: string,
  userId: string,
  role: "admin" | "member",
): Promise<SocialMembership> {
  const body = await requestJson(
    session,
    `/api/groups/${encodeURIComponent(groupId)}/members/${encodeURIComponent(userId)}`,
    jsonInit("PATCH", { role }),
  );
  return isSocialMembership(body) ? body : invalidResponse("membership");
}

export async function removeGroupMember(
  session: AuthSession,
  groupId: string,
  userId: string,
): Promise<void> {
  await requestJson(
    session,
    `/api/groups/${encodeURIComponent(groupId)}/members/${encodeURIComponent(userId)}`,
    { method: "DELETE" },
  );
}

export async function transferGroupOwnership(
  session: AuthSession,
  groupId: string,
  userId: string,
): Promise<SocialGroup> {
  const body = await requestJson(
    session,
    `/api/groups/${encodeURIComponent(groupId)}/owner`,
    jsonInit("PUT", { user_id: userId }),
  );
  return isSocialGroup(body) ? body : invalidResponse("group");
}

export async function listGeneralPosts(
  session: AuthSession,
  query: PostFeedQuery = {},
  signal?: AbortSignal,
): Promise<SocialCursorPage<SocialPost>> {
  const qs = buildQuery({ before: query.before, limit: query.limit });
  const body = await requestJson(session, `/api/posts${qs}`, { signal });
  return parseCursorPage(body, isSocialPost, "post feed");
}

export async function listGroupPosts(
  session: AuthSession,
  groupId: string,
  query: PostFeedQuery = {},
  signal?: AbortSignal,
): Promise<SocialCursorPage<SocialPost>> {
  const qs = buildQuery({ before: query.before, limit: query.limit });
  const body = await requestJson(
    session,
    `/api/groups/${encodeURIComponent(groupId)}/posts${qs}`,
    { signal },
  );
  return parseCursorPage(body, isSocialPost, "group feed");
}

export async function listMyPosts(
  session: AuthSession,
  query: PostFeedQuery = {},
  signal?: AbortSignal,
): Promise<SocialCursorPage<SocialPost>> {
  const qs = buildQuery({ before: query.before, limit: query.limit });
  const body = await requestJson(session, `/api/me/posts${qs}`, { signal });
  return parseCursorPage(body, isSocialPost, "my posts");
}

export async function createPost(
  session: AuthSession,
  input: CreatePostInput,
): Promise<SocialPost> {
  const payload: CreatePostInput = {
    body: input.body,
    ...(input.title !== undefined ? { title: input.title } : {}),
    ...(input.group_id !== undefined ? { group_id: input.group_id } : {}),
  };
  const body = await requestJson(session, "/api/posts", jsonInit("POST", payload));
  return isSocialPost(body) ? body : invalidResponse("post");
}

export async function getPost(
  session: AuthSession,
  postId: string,
  signal?: AbortSignal,
): Promise<SocialPost> {
  const body = await requestJson(
    session,
    `/api/posts/${encodeURIComponent(postId)}`,
    { signal },
  );
  return isSocialPost(body) ? body : invalidResponse("post");
}

export async function updatePost(
  session: AuthSession,
  postId: string,
  patch: UpdatePostInput,
): Promise<SocialPost> {
  const payload: UpdatePostInput = {
    ...(patch.body !== undefined ? { body: patch.body } : {}),
    ...(patch.title !== undefined ? { title: patch.title } : {}),
  };
  if (Object.keys(payload).length === 0) {
    throw new SocialApiError("Provide at least one field to update.", 400, "empty_patch");
  }
  const body = await requestJson(
    session,
    `/api/posts/${encodeURIComponent(postId)}`,
    jsonInit("PATCH", payload),
  );
  return isSocialPost(body) ? body : invalidResponse("post");
}

export async function deletePost(
  session: AuthSession,
  postId: string,
): Promise<void> {
  await requestJson(session, `/api/posts/${encodeURIComponent(postId)}`, {
    method: "DELETE",
  });
}

export async function listPostComments(
  session: AuthSession,
  postId: string,
  query: CommentListQuery = {},
  signal?: AbortSignal,
): Promise<SocialCursorPage<SocialComment>> {
  const qs = buildQuery({ after: query.after, limit: query.limit });
  const body = await requestJson(
    session,
    `/api/posts/${encodeURIComponent(postId)}/comments${qs}`,
    { signal },
  );
  return parseCursorPage(body, isSocialComment, "comment list");
}

export async function createComment(
  session: AuthSession,
  postId: string,
  bodyText: string,
): Promise<SocialComment> {
  const body = await requestJson(
    session,
    `/api/posts/${encodeURIComponent(postId)}/comments`,
    jsonInit("POST", { body: bodyText }),
  );
  return isSocialComment(body) ? body : invalidResponse("comment");
}

export async function updateComment(
  session: AuthSession,
  commentId: string,
  bodyText: string,
): Promise<SocialComment> {
  const body = await requestJson(
    session,
    `/api/comments/${encodeURIComponent(commentId)}`,
    jsonInit("PATCH", { body: bodyText }),
  );
  return isSocialComment(body) ? body : invalidResponse("comment");
}

export async function deleteComment(
  session: AuthSession,
  commentId: string,
): Promise<void> {
  await requestJson(session, `/api/comments/${encodeURIComponent(commentId)}`, {
    method: "DELETE",
  });
}

export async function setPostReaction(
  session: AuthSession,
  postId: string,
  reaction: ReactionKey,
): Promise<SocialPost> {
  const body = await requestJson(
    session,
    `/api/posts/${encodeURIComponent(postId)}/reaction`,
    jsonInit("PUT", { reaction }),
  );
  return isSocialPost(body) ? body : invalidResponse("post");
}

export async function removePostReaction(
  session: AuthSession,
  postId: string,
): Promise<void> {
  await requestJson(
    session,
    `/api/posts/${encodeURIComponent(postId)}/reaction`,
    { method: "DELETE" },
  );
}

export async function setCommentReaction(
  session: AuthSession,
  commentId: string,
  reaction: ReactionKey,
): Promise<SocialComment> {
  const body = await requestJson(
    session,
    `/api/comments/${encodeURIComponent(commentId)}/reaction`,
    jsonInit("PUT", { reaction }),
  );
  return isSocialComment(body) ? body : invalidResponse("comment");
}

export async function removeCommentReaction(
  session: AuthSession,
  commentId: string,
): Promise<void> {
  await requestJson(
    session,
    `/api/comments/${encodeURIComponent(commentId)}/reaction`,
    { method: "DELETE" },
  );
}

export async function uploadPostImage(
  session: AuthSession,
  postId: string,
  file: File,
): Promise<PostImage> {
  const formData = new FormData();
  formData.append("file", file);
  const body = await requestJson(
    session,
    `/api/posts/${encodeURIComponent(postId)}/images`,
    { method: "POST", body: formData },
  );
  return isPostImage(body) ? body : invalidResponse("post image");
}

export async function deletePostImage(
  session: AuthSession,
  postId: string,
  imageId: string,
): Promise<void> {
  await requestJson(
    session,
    `/api/posts/${encodeURIComponent(postId)}/images/${encodeURIComponent(imageId)}`,
    { method: "DELETE" },
  );
}

export async function reorderPostImages(
  session: AuthSession,
  postId: string,
  imageIds: string[],
): Promise<PostImage[]> {
  const body = await requestJson(
    session,
    `/api/posts/${encodeURIComponent(postId)}/images/order`,
    jsonInit("PUT", { image_ids: imageIds }),
  );
  if (!Array.isArray(body) || !body.every(isPostImage)) {
    return invalidResponse("post images");
  }
  return body;
}
