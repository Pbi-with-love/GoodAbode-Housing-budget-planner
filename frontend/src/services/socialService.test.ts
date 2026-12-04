import { afterEach, describe, expect, it, vi } from "vitest";
import type { AuthSession } from "../lib/auth";
import { SocialApiError } from "../lib/social";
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

const samplePost = {
  id: "33333333-3333-4333-8333-333333333333",
  group_id: null,
  author: { id: session.user.id, name: "An" },
  title: "Hello",
  body: "First post",
  comment_count: 1,
  created_at: "2026-06-01T11:00:00Z",
  updated_at: "2026-06-01T11:00:00Z",
};

const sampleComment = {
  id: "44444444-4444-4444-8444-444444444444",
  post_id: samplePost.id,
  author: { id: session.user.id, name: "An" },
  body: "Nice post!",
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
});
