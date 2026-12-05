import { afterEach, describe, expect, it, vi } from "vitest";
import type { AuthSession } from "../lib/auth";
import {
  authorInitials,
  getPostPreviewComments,
  isSocialComment,
  isSocialPost,
  SocialApiError,
  socialErrorText,
  socialInteractionErrorText,
  validatePostImageFiles,
  type PostImage,
} from "../lib/social";
import * as social from "./socialService";

const session: AuthSession = {
  user: {
    id: "11111111-1111-4111-8111-111111111111",
    name: "An",
    email: "an@example.com",
    created_at: "2026-01-01T00:00:00Z",
    role: "tenant",
  },
  access_token: "test-token",
  token_type: "Bearer",
  expires_at: "2027-01-01T00:00:00Z",
};

const sampleGroup = {
  id: "22222222-2222-4222-8222-222222222222",
  created_by: session.user.id,
  name: "Tampere Cycling",
  description: "Weekend rides",
  created_at: "2026-06-01T10:00:00Z",
  updated_at: "2026-06-01T10:00:00Z",
  member_count: 3,
  my_role: "owner" as const,
};

const sampleMembership = {
  group_id: sampleGroup.id,
  user_id: session.user.id,
  role: "member" as const,
  joined_at: "2026-06-01T10:00:00Z",
};

const sampleMember = {
  user_id: session.user.id,
  name: "An",
  role: "owner" as const,
  joined_at: "2026-06-01T10:00:00Z",
};

const sampleImage: PostImage = {
  id: "66666666-6666-4666-8666-666666666666",
  urls: {
    thumb: "/media/posts/33333333-3333-4333-8333-333333333333/66666666-6666-4666-8666-666666666666-thumb.webp",
    medium: "/media/posts/33333333-3333-4333-8333-333333333333/66666666-6666-4666-8666-666666666666-medium.webp",
    large: "/media/posts/33333333-3333-4333-8333-333333333333/66666666-6666-4666-8666-666666666666-large.webp",
  },
  width: 1200,
  height: 800,
  display_order: 0,
};

const samplePost = {
  id: "33333333-3333-4333-8333-333333333333",
  group_id: null,
  author: { id: session.user.id, name: "An" },
  title: "Hello",
  body: "First post",
  comment_count: 1,
  reactions: { like: 2 },
  my_reaction: null as "like" | "love" | "haha" | "wow" | "sad" | null,
  images: [sampleImage],
  created_at: "2026-06-01T11:00:00Z",
  updated_at: "2026-06-01T11:00:00Z",
};

const sampleComment = {
  id: "44444444-4444-4444-8444-444444444444",
  post_id: samplePost.id,
  author: { id: session.user.id, name: "An" },
  body: "Nice post!",
  reactions: { like: 1, love: 2 },
  my_reaction: "love" as const,
  created_at: "2026-06-01T12:00:00Z",
  updated_at: "2026-06-01T12:00:00Z",
};

function mockJson(body: unknown, status = 200) {
  const fetchMock = vi.fn<typeof fetch>(() =>
    Promise.resolve(
      status === 204
        ? new Response(null, { status: 204 })
        : new Response(JSON.stringify(body), {
            status,
            headers: { "Content-Type": "application/json" },
          }),
    ),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function callOf(fetchMock: ReturnType<typeof mockJson>, index = 0) {
  const call = fetchMock.mock.calls[index];
  expect(call).toBeDefined();
  return [String(call![0]), call![1] ?? {}] as const;
}

function jsonBodyOf(fetchMock: ReturnType<typeof mockJson>, index = 0) {
  const [, init] = callOf(fetchMock, index);
  return JSON.parse(String(init.body));
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("socialService", () => {
  it("requests realtime status with Bearer auth", async () => {
    const fetchMock = mockJson({ fanout: "ready" });
    const res = await social.getRealtimeStatus(session);
    expect(res).toEqual({ fanout: "ready" });
    const [url, init] = callOf(fetchMock);
    expect(url).toBe("/api/social/realtime/status");
    expect((init.headers as Headers).get("Authorization")).toBe("Bearer test-token");
  });

  it("lists groups and my groups with search and pagination query params", async () => {
    const page = { items: [sampleGroup], page: 2, page_size: 10, total: 12 };
    const fetchMock = mockJson(page);
    await social.listGroups(session, { page: 2, page_size: 10, q: "  cycling " });
    expect(callOf(fetchMock, 0)[0]).toBe("/api/groups?page=2&page_size=10&q=cycling");

    await social.listMyGroups(session, { page: 1, q: "ride" });
    expect(callOf(fetchMock, 1)[0]).toBe("/api/me/groups?page=1&q=ride");
  });

  it("creates, gets, updates, and deletes groups with strict payloads", async () => {
    let fetchMock = mockJson(sampleGroup, 201);
    await social.createGroup(session, { name: "Tampere Cycling", description: "Weekend rides" });
    expect(callOf(fetchMock)[0]).toBe("/api/groups");
    expect(callOf(fetchMock)[1].method).toBe("POST");
    expect(jsonBodyOf(fetchMock)).toEqual({
      name: "Tampere Cycling",
      description: "Weekend rides",
    });

    fetchMock = mockJson(sampleGroup);
    await social.getGroup(session, sampleGroup.id);
    expect(callOf(fetchMock)[0]).toBe(`/api/groups/${sampleGroup.id}`);

    fetchMock = mockJson(sampleGroup);
    await social.updateGroup(session, sampleGroup.id, { name: "Updated Name" });
    expect(callOf(fetchMock)[1].method).toBe("PATCH");
    expect(jsonBodyOf(fetchMock)).toEqual({ name: "Updated Name" });

    fetchMock = mockJson(null, 204);
    await social.deleteGroup(session, sampleGroup.id);
    expect(callOf(fetchMock)[0]).toBe(`/api/groups/${sampleGroup.id}`);
    expect(callOf(fetchMock)[1].method).toBe("DELETE");
  });

  it("handles group membership, roles, removal, and ownership transfer", async () => {
    const targetUserId = "55555555-5555-4555-8555-555555555555";
    let fetchMock = mockJson({ items: [sampleMember], page: 1, page_size: 20, total: 1 });
    await social.listGroupMembers(session, sampleGroup.id, { page: 1, page_size: 20 });
    expect(callOf(fetchMock)[0]).toBe(`/api/groups/${sampleGroup.id}/members?page=1&page_size=20`);

    fetchMock = mockJson(sampleMembership, 201);
    await social.joinGroup(session, sampleGroup.id);
    expect(callOf(fetchMock)[0]).toBe(`/api/groups/${sampleGroup.id}/members/me`);
    expect(callOf(fetchMock)[1].method).toBe("PUT");

    fetchMock = mockJson(null, 204);
    await social.leaveGroup(session, sampleGroup.id);
    expect(callOf(fetchMock)[0]).toBe(`/api/groups/${sampleGroup.id}/members/me`);
    expect(callOf(fetchMock)[1].method).toBe("DELETE");

    fetchMock = mockJson({ ...sampleMembership, role: "admin" });
    await social.updateGroupMemberRole(session, sampleGroup.id, targetUserId, "admin");
    expect(callOf(fetchMock)[0]).toBe(`/api/groups/${sampleGroup.id}/members/${targetUserId}`);
    expect(callOf(fetchMock)[1].method).toBe("PATCH");
    expect(jsonBodyOf(fetchMock)).toEqual({ role: "admin" });

    fetchMock = mockJson(null, 204);
    await social.removeGroupMember(session, sampleGroup.id, targetUserId);
    expect(callOf(fetchMock)[0]).toBe(`/api/groups/${sampleGroup.id}/members/${targetUserId}`);
    expect(callOf(fetchMock)[1].method).toBe("DELETE");

    fetchMock = mockJson(sampleGroup);
    await social.transferGroupOwnership(session, sampleGroup.id, targetUserId);
    expect(callOf(fetchMock)[0]).toBe(`/api/groups/${sampleGroup.id}/owner`);
    expect(callOf(fetchMock)[1].method).toBe("PUT");
    expect(jsonBodyOf(fetchMock)).toEqual({ user_id: targetUserId });
  });

  it("handles general, group, and personal post feeds plus post CRUD", async () => {
    const cursorPage = { items: [samplePost], next_cursor: "abc123" };
    let fetchMock = mockJson(cursorPage);
    await social.listGeneralPosts(session, { before: "cur1", limit: 15 });
    expect(callOf(fetchMock, 0)[0]).toBe("/api/posts?before=cur1&limit=15");

    await social.listGroupPosts(session, sampleGroup.id, { before: "cur2" });
    expect(callOf(fetchMock, 1)[0]).toBe(`/api/groups/${sampleGroup.id}/posts?before=cur2`);

    await social.listMyPosts(session, { limit: 10 });
    expect(callOf(fetchMock, 2)[0]).toBe("/api/me/posts?limit=10");

    fetchMock = mockJson(samplePost, 201);
    await social.createPost(session, { body: "Hello world", title: "Hi", group_id: sampleGroup.id });
    expect(callOf(fetchMock)[0]).toBe("/api/posts");
    expect(jsonBodyOf(fetchMock)).toEqual({
      body: "Hello world",
      title: "Hi",
      group_id: sampleGroup.id,
    });

    fetchMock = mockJson(samplePost);
    await social.getPost(session, samplePost.id);
    expect(callOf(fetchMock)[0]).toBe(`/api/posts/${samplePost.id}`);

    fetchMock = mockJson(samplePost);
    await social.updatePost(session, samplePost.id, { body: "Edited body" });
    expect(callOf(fetchMock)[0]).toBe(`/api/posts/${samplePost.id}`);
    expect(callOf(fetchMock)[1].method).toBe("PATCH");
    expect(jsonBodyOf(fetchMock)).toEqual({ body: "Edited body" });

    fetchMock = mockJson(null, 204);
    await social.deletePost(session, samplePost.id);
    expect(callOf(fetchMock)[0]).toBe(`/api/posts/${samplePost.id}`);
    expect(callOf(fetchMock)[1].method).toBe("DELETE");
  });

  it("handles comment listing with after cursor and comment CRUD", async () => {
    let fetchMock = mockJson({ items: [sampleComment], next_cursor: "next1" });
    await social.listPostComments(session, samplePost.id, { after: "c0", limit: 25 });
    expect(callOf(fetchMock)[0]).toBe(`/api/posts/${samplePost.id}/comments?after=c0&limit=25`);

    fetchMock = mockJson(sampleComment, 201);
    await social.createComment(session, samplePost.id, "Nice post!");
    expect(callOf(fetchMock)[0]).toBe(`/api/posts/${samplePost.id}/comments`);
    expect(callOf(fetchMock)[1].method).toBe("POST");
    expect(jsonBodyOf(fetchMock)).toEqual({ body: "Nice post!" });

    fetchMock = mockJson(sampleComment);
    await social.updateComment(session, sampleComment.id, "Edited comment");
    expect(callOf(fetchMock)[0]).toBe(`/api/comments/${sampleComment.id}`);
    expect(callOf(fetchMock)[1].method).toBe("PATCH");
    expect(jsonBodyOf(fetchMock)).toEqual({ body: "Edited comment" });

    fetchMock = mockJson(null, 204);
    await social.deleteComment(session, sampleComment.id);
    expect(callOf(fetchMock)[0]).toBe(`/api/comments/${sampleComment.id}`);
    expect(callOf(fetchMock)[1].method).toBe("DELETE");
  });

  it("throws SocialApiError preserving HTTP status and backend error code", async () => {
    mockJson({ error: "Transfer ownership before leaving.", code: "conflict" }, 409);
    await expect(social.leaveGroup(session, sampleGroup.id)).rejects.toMatchObject({
      name: "SocialApiError",
      message: "Transfer ownership before leaving.",
      status: 409,
      code: "conflict",
    });

    mockJson({ error: "Group was not found.", code: "not_found" }, 404);
    await expect(social.getGroup(session, sampleGroup.id)).rejects.toBeInstanceOf(SocialApiError);
  });

  it("rejects empty PATCH requests locally before calling fetch", async () => {
    const fetchMock = mockJson({});
    await expect(social.updateGroup(session, sampleGroup.id, {})).rejects.toMatchObject({
      status: 400,
      code: "empty_patch",
    });
    await expect(social.updatePost(session, samplePost.id, {})).rejects.toMatchObject({
      status: 400,
      code: "empty_patch",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects malformed payloads cleanly", async () => {
    mockJson({ items: [{ bad: true }], next_cursor: null });
    await expect(social.listGeneralPosts(session)).rejects.toMatchObject({
      status: 502,
      code: "invalid_response",
    });
  });

  it("handles setting and removing post reactions", async () => {
    const reactedPost = {
      ...samplePost,
      reactions: { like: 2, love: 1 },
      my_reaction: "love" as const,
    };
    let fetchMock = mockJson(reactedPost);
    const res = await social.setPostReaction(session, samplePost.id, "love");
    expect(res).toEqual(reactedPost);
    const [url, init] = callOf(fetchMock);
    expect(url).toBe(`/api/posts/${samplePost.id}/reaction`);
    expect(init.method).toBe("PUT");
    expect(jsonBodyOf(fetchMock)).toEqual({ reaction: "love" });

    fetchMock = mockJson(null, 204);
    await social.removePostReaction(session, samplePost.id);
    expect(callOf(fetchMock)[0]).toBe(`/api/posts/${samplePost.id}/reaction`);
    expect(callOf(fetchMock)[1].method).toBe("DELETE");
  });

  it("handles setting and removing comment reactions", async () => {
    const updatedComment = { ...sampleComment, reactions: { haha: 1 }, my_reaction: "haha" as const };
    let fetchMock = mockJson(updatedComment);
    const res = await social.setCommentReaction(session, sampleComment.id, "haha");
    expect(res).toEqual(updatedComment);
    expect(callOf(fetchMock)[0]).toBe(`/api/comments/${sampleComment.id}/reaction`);
    expect(callOf(fetchMock)[1].method).toBe("PUT");
    expect(jsonBodyOf(fetchMock)).toEqual({ reaction: "haha" });

    fetchMock = mockJson(null, 204);
    await social.removeCommentReaction(session, sampleComment.id);
    expect(callOf(fetchMock)[0]).toBe(`/api/comments/${sampleComment.id}/reaction`);
    expect(callOf(fetchMock)[1].method).toBe("DELETE");
  });

  it("handles uploading, deleting, and reordering post images", async () => {
    const file = new File(["img"], "photo.jpg", { type: "image/jpeg" });
    let fetchMock = mockJson(sampleImage, 201);
    const uploaded = await social.uploadPostImage(session, samplePost.id, file);
    expect(uploaded).toEqual(sampleImage);
    const [uploadUrl, uploadInit] = callOf(fetchMock);
    expect(uploadUrl).toBe(`/api/posts/${samplePost.id}/images`);
    expect(uploadInit.method).toBe("POST");
    expect(uploadInit.body).toBeInstanceOf(FormData);
    expect((uploadInit.body as FormData).get("file")).toBe(file);

    fetchMock = mockJson(null, 204);
    await social.deletePostImage(session, samplePost.id, sampleImage.id);
    expect(callOf(fetchMock)[0]).toBe(`/api/posts/${samplePost.id}/images/${sampleImage.id}`);
    expect(callOf(fetchMock)[1].method).toBe("DELETE");

    const image2: PostImage = { ...sampleImage, id: "77777777-7777-4777-8777-777777777777", display_order: 1 };
    fetchMock = mockJson([image2, { ...sampleImage, display_order: 1 }]);
    const reordered = await social.reorderPostImages(session, samplePost.id, [image2.id, sampleImage.id]);
    expect(reordered).toHaveLength(2);
    expect(callOf(fetchMock)[0]).toBe(`/api/posts/${samplePost.id}/images/order`);
    expect(callOf(fetchMock)[1].method).toBe("PUT");
    expect(jsonBodyOf(fetchMock)).toEqual({ image_ids: [image2.id, sampleImage.id] });
  });

  it("rejects posts and comments missing interaction fields in type guards", () => {
    const omit = <T extends Record<string, unknown>>(obj: T, key: keyof T) => {
      const copy: Record<string, unknown> = { ...obj };
      delete copy[key as string];
      return copy;
    };
    expect(isSocialPost(samplePost)).toBe(true);
    expect(isSocialPost({ ...samplePost, preview_comments: [] })).toBe(true);
    expect(isSocialPost({ ...samplePost, preview_comments: [sampleComment] })).toBe(true);
    expect(isSocialPost({ ...samplePost, preview_comments: [{ bad: true }] })).toBe(false);
    expect(isSocialPost({ ...samplePost, preview_comments: "nope" })).toBe(false);
    expect(getPostPreviewComments(samplePost)).toEqual([]);
    expect(getPostPreviewComments({ ...samplePost, preview_comments: [sampleComment] })).toEqual([
      sampleComment,
    ]);
    expect(authorInitials("Chi Member")).toBe("CM");
    expect(authorInitials("Alice")).toBe("AL");
    expect(authorInitials("")).toBe("?");
    expect(isSocialPost({ ...samplePost, reactions: {}, my_reaction: null })).toBe(true);
    expect(isSocialPost(omit(samplePost, "reactions"))).toBe(false);
    expect(isSocialPost(omit(samplePost, "my_reaction"))).toBe(false);
    expect(isSocialPost(omit(samplePost, "images"))).toBe(false);
    expect(isSocialPost({ ...samplePost, reactions: { angry: 1 } })).toBe(false);
    expect(isSocialPost({ ...samplePost, reactions: { like: 0 } })).toBe(false);
    expect(isSocialPost({ ...samplePost, my_reaction: "angry" })).toBe(false);

    expect(isSocialComment(sampleComment)).toBe(true);
    expect(isSocialComment({ ...sampleComment, reactions: {}, my_reaction: null })).toBe(true);
    expect(isSocialComment(omit(sampleComment, "reactions"))).toBe(false);
    expect(isSocialComment(omit(sampleComment, "my_reaction"))).toBe(false);
    expect(isSocialComment({ ...sampleComment, reactions: { angry: 1 } })).toBe(false);
    expect(isSocialComment({ ...sampleComment, reactions: { like: 0 } })).toBe(false);
    expect(isSocialComment({ ...sampleComment, my_reaction: "angry" })).toBe(false);
  });

  it("maps backend error codes and validates client image files", () => {
    expect(socialErrorText(new SocialApiError("raw", 400, "image_file_required"))).toMatch(/choose an image/i);
    expect(socialErrorText(new SocialApiError("raw", 400, "invalid_multipart"))).toMatch(/upload request/i);
    expect(socialErrorText(new SocialApiError("raw", 409, "image_limit"))).toMatch(/at most 4/i);
    expect(socialErrorText(new SocialApiError("raw", 413, "image_too_large"))).toMatch(/10 MB/i);
    expect(socialErrorText(new SocialApiError("raw", 415, "unsupported_image_type"))).toMatch(/JPEG, PNG, WebP, or HEIC/i);
    expect(socialErrorText(new SocialApiError("raw", 404, "image_not_found"))).toMatch(/photo was not found/i);
    expect(socialErrorText(new SocialApiError("raw", 400, "invalid_image_order"))).toMatch(/reorder/i);
    expect(socialInteractionErrorText(new SocialApiError("Forbidden", 403, "forbidden"), "post_reaction")).toMatch(/Join this group to react to posts/i);
    expect(socialInteractionErrorText(new SocialApiError("Forbidden", 403, "forbidden"), "comment_reaction")).toMatch(/Join this group to react to comments/i);
    expect(socialInteractionErrorText(new SocialApiError("Not found", 404, "not_found"), "post_reaction")).toMatch(/post could not be found/i);
    expect(socialInteractionErrorText(new SocialApiError("Not found", 404, "not_found"), "comment_reaction")).toMatch(/comment could not be found/i);
    expect(socialInteractionErrorText(new SocialApiError("Bad request", 400, "bad_request"), "post_reaction")).toMatch(/reaction is not supported/i);

    const ok1 = new File(["a"], "a.jpg", { type: "image/jpeg" });
    const badType = new File(["a"], "doc.txt", { type: "text/plain" });
    const tooBig = new File([new Uint8Array(10 * 1024 * 1024 + 1)], "huge.png", { type: "image/png" });
    const result = validatePostImageFiles([ok1, badType, tooBig], 0);
    expect(result.accepted).toEqual([ok1]);
    expect(result.errors).toHaveLength(2);
  });
});
