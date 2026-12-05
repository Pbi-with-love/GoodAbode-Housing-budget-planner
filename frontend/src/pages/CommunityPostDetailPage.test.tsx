import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthContext, type AuthContextValue } from "../auth/AuthContext";
import type { AuthSession, AuthUser } from "../lib/auth";
import {
  SocialApiError,
  type PostImage,
  type SocialComment,
  type SocialGroup,
  type SocialPost,
} from "../lib/social";
import {
  SocialRealtimeContext,
  type SocialChangedEvent,
  type SocialRealtimeClient,
  type SocialTarget,
} from "../realtime/SocialRealtimeContext";
import * as socialApi from "../services/socialService";
import CommunityPostDetailPage from "./CommunityPostDetailPage";

vi.mock("../services/messagingService", () => ({
  MESSAGE_READ_EVENT: "messages-read",
  unreadMessageCount: vi.fn().mockResolvedValue(0),
}));

vi.mock("../services/socialService", () => ({
  getPost: vi.fn(),
  updatePost: vi.fn(),
  deletePost: vi.fn(),
  getGroup: vi.fn(),
  joinGroup: vi.fn(),
  listPostComments: vi.fn(),
  createComment: vi.fn(),
  updateComment: vi.fn(),
  deleteComment: vi.fn(),
  setPostReaction: vi.fn(),
  removePostReaction: vi.fn(),
  setCommentReaction: vi.fn(),
  removeCommentReaction: vi.fn(),
  uploadPostImage: vi.fn(),
  deletePostImage: vi.fn(),
  reorderPostImages: vi.fn(),
}));

const alice: AuthUser = {
  id: "u1",
  name: "Alice Author",
  email: "alice@example.com",
  created_at: "2026-01-01T00:00:00Z",
  role: "tenant",
};

const bob: AuthUser = {
  id: "u2",
  name: "Bob Member",
  email: "bob@example.com",
  created_at: "2026-01-01T00:00:00Z",
  role: "tenant",
};

const platformAdmin: AuthUser = {
  id: "u-admin",
  name: "Platform Admin",
  email: "admin@example.com",
  created_at: "2026-01-01T00:00:00Z",
  role: "admin",
};

function makeSession(user: AuthUser = alice): AuthSession {
  return {
    user,
    access_token: `token-${user.id}`,
    token_type: "Bearer",
    expires_at: "2027-01-01T00:00:00Z",
  };
}

const generalPost: SocialPost = {
  id: "p1",
  group_id: null,
  author: { id: "u1", name: "Alice Author" },
  title: "Welcome to the neighborhood",
  body: "Feel free to introduce yourself here.",
  comment_count: 2,
  reactions: { like: 3 },
  my_reaction: null,
  images: [],
  created_at: "2026-11-30T10:00:00Z",
  updated_at: "2026-11-30T10:00:00Z",
};

const groupPost: SocialPost = {
  id: "p2",
  group_id: "g1",
  author: { id: "u1", name: "Alice Author" },
  title: "Weekend Trail Run",
  body: "Starting at 7:30am near the bridge.",
  comment_count: 2,
  reactions: { like: 1 },
  my_reaction: null,
  images: [],
  created_at: "2026-11-30T12:00:00Z",
  updated_at: "2026-11-30T12:30:00Z",
};

const groupData: SocialGroup = {
  id: "g1",
  created_by: "u3",
  name: "Morning Runners",
  description: "Local running club.",
  created_at: "2026-10-01T00:00:00Z",
  updated_at: "2026-10-01T00:00:00Z",
  member_count: 12,
  my_role: "member",
};

const comment1: SocialComment = {
  id: "c1",
  post_id: "p1",
  author: { id: "u1", name: "Alice Author" },
  body: "First comment in ascending order.",
  reactions: {},
  my_reaction: null,
  created_at: "2026-11-30T10:05:00Z",
  updated_at: "2026-11-30T10:05:00Z",
};

const comment2: SocialComment = {
  id: "c2",
  post_id: "p1",
  author: { id: "u2", name: "Bob Member" },
  body: "Second comment in ascending order.",
  reactions: { like: 1 },
  my_reaction: null,
  created_at: "2026-11-30T10:10:00Z",
  updated_at: "2026-11-30T10:15:00Z",
};

function createMockRealtime() {
  const eventListeners = new Set<(event: SocialChangedEvent) => void>();
  const subscribe = vi.fn<(target: SocialTarget) => Promise<boolean>>().mockResolvedValue(true);
  const unsubscribe = vi.fn<(target: SocialTarget) => Promise<void>>().mockResolvedValue();

  const client: SocialRealtimeClient = {
    connect: vi.fn(),
    disconnect: vi.fn(),
    subscribe,
    unsubscribe,
    onEvent: (listener) => {
      eventListeners.add(listener);
      return () => {
        eventListeners.delete(listener);
      };
    },
    onResync: () => () => {},
    getStatus: () => "connected",
    onStatusChange: () => () => {},
  };

  return {
    client,
    subscribe,
    unsubscribe,
    emit(event: SocialChangedEvent) {
      for (const listener of eventListeners) {
        listener(event);
      }
    },
  };
}

function renderDetail({
  postId = "p1",
  signedIn = true,
  user = alice,
  realtime = null,
}: {
  postId?: string;
  signedIn?: boolean;
  user?: AuthUser;
  realtime?: SocialRealtimeClient | null;
} = {}) {
  const session = signedIn ? makeSession(user) : null;
  const auth = {
    session,
    user: signedIn ? user : null,
    isAuthenticated: signedIn,
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    updateProfile: vi.fn(),
  } as AuthContextValue;

  return {
    session,
    ...render(
      <AuthContext.Provider value={auth}>
        <SocialRealtimeContext.Provider value={realtime}>
          <MemoryRouter initialEntries={[`/community/posts/${postId}`]}>
            <Routes>
              <Route
                path="/community/posts/:postId"
                element={<CommunityPostDetailPage />}
              />
              <Route path="/community" element={<h1>General feed destination</h1>} />
              <Route
                path="/community/groups/:groupId"
                element={<h1>Group destination</h1>}
              />
              <Route path="/login" element={<h1>Login page</h1>} />
            </Routes>
          </MemoryRouter>
        </SocialRealtimeContext.Provider>
      </AuthContext.Provider>,
    ),
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(socialApi.getPost).mockResolvedValue(generalPost);
  vi.mocked(socialApi.getGroup).mockResolvedValue(groupData);
  vi.mocked(socialApi.listPostComments).mockResolvedValue({
    items: [comment1, comment2],
    next_cursor: null,
  });
  vi.mocked(socialApi.createComment).mockResolvedValue({
    id: "c3",
    post_id: "p1",
    author: { id: "u1", name: "Alice Author" },
    body: "Thanks everyone!",
    reactions: {},
    my_reaction: null,
    created_at: "2026-11-30T10:20:00Z",
    updated_at: "2026-11-30T10:20:00Z",
  });
  vi.mocked(socialApi.updateComment).mockResolvedValue({
    ...comment1,
    body: "Edited first comment.",
    updated_at: "2026-11-30T10:25:00Z",
  });
  vi.mocked(socialApi.deleteComment).mockResolvedValue();
  vi.mocked(socialApi.updatePost).mockResolvedValue({
    ...generalPost,
    title: "Updated Welcome",
    body: "Updated body text.",
    updated_at: "2026-11-30T11:00:00Z",
  });
  vi.mocked(socialApi.deletePost).mockResolvedValue();
  vi.mocked(socialApi.joinGroup).mockResolvedValue({
    group_id: "g1",
    user_id: "u2",
    role: "member",
    joined_at: "2026-12-01T00:00:00Z",
  });
});

describe("CommunityPostDetailPage", () => {
  it("shows signed-out guard without making API calls", () => {
    renderDetail({ signedIn: false });
    expect(screen.getByRole("heading", { name: "Community post" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login");
    expect(socialApi.getPost).not.toHaveBeenCalled();
    expect(socialApi.listPostComments).not.toHaveBeenCalled();
  });

  it("renders post and comments in ascending order as plain text", async () => {
    vi.mocked(socialApi.listPostComments).mockResolvedValue({
      items: [
        comment1,
        {
          ...comment2,
          body: '<script>alert("xss")</script>',
        },
      ],
      next_cursor: null,
    });

    renderDetail();

    expect(
      await screen.findByRole("heading", { name: generalPost.title! }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "← Back to General feed" })).toHaveAttribute(
      "href",
      "/community",
    );
    expect(screen.getByRole("heading", { name: "Comments (2)" })).toBeInTheDocument();

    const commentItems = screen.getAllByRole("listitem");
    expect(within(commentItems[0]).getByText(comment1.body)).toBeInTheDocument();
    expect(
      within(commentItems[1]).getByText('<script>alert("xss")</script>'),
    ).toBeInTheDocument();
    expect(within(commentItems[1]).getByText("(edited)")).toBeInTheDocument();
  });

  it("shows a clean Post not found state on 404", async () => {
    vi.mocked(socialApi.getPost).mockRejectedValue(
      new SocialApiError("Post was not found.", 404, "not_found"),
    );

    renderDetail();

    expect(
      await screen.findByRole("heading", { name: "Post not found" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "← Back to General feed" }),
    ).toHaveAttribute("href", "/community");
  });

  it("paginates comments with after cursor using Load more comments", async () => {
    const comment3: SocialComment = {
      id: "c3",
      post_id: "p1",
      author: { id: "u2", name: "Bob Member" },
      body: "Third comment loaded via cursor.",
      reactions: {},
      my_reaction: null,
      created_at: "2026-11-30T10:30:00Z",
      updated_at: "2026-11-30T10:30:00Z",
    };

    vi.mocked(socialApi.listPostComments)
      .mockResolvedValueOnce({ items: [comment1], next_cursor: "after-c1" })
      .mockResolvedValueOnce({ items: [comment1, comment3], next_cursor: null });

    const user = userEvent.setup();
    const { session } = renderDetail();

    const loadMore = await screen.findByRole("button", {
      name: "Load more comments",
    });
    await user.click(loadMore);

    await waitFor(() =>
      expect(socialApi.listPostComments).toHaveBeenNthCalledWith(2, session, "p1", {
        after: "after-c1",
        limit: 20,
      }),
    );
    expect(await screen.findByText("Third comment loaded via cursor.")).toBeInTheDocument();
    expect(screen.getAllByText(comment1.body)).toHaveLength(1);
    expect(
      screen.queryByRole("button", { name: "Load more comments" }),
    ).not.toBeInTheDocument();
  });

  it("supports creating, editing, and deleting comments and editing/deleting the post", async () => {
    const user = userEvent.setup();
    const { session } = renderDetail({ user: alice });

    await screen.findByRole("heading", { name: generalPost.title! });

    // Create comment
    await user.type(screen.getByLabelText("Add a comment"), "Thanks everyone!");
    await user.click(screen.getByRole("button", { name: "Post comment" }));
    await waitFor(() =>
      expect(socialApi.createComment).toHaveBeenCalledWith(
        session,
        "p1",
        "Thanks everyone!",
      ),
    );
    expect(await screen.findByText("Thanks everyone!")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Comments (3)" })).toBeInTheDocument();

    // Edit own comment via overflow menu
    const items = screen.getAllByRole("listitem");
    await user.click(within(items[0]).getByRole("button", { name: "Comment actions" }));
    await user.click(within(items[0]).getByRole("menuitem", { name: "Edit" }));
    const editBox = within(items[0]).getByLabelText("Edit comment");
    await user.clear(editBox);
    await user.type(editBox, "Edited first comment.");
    await user.click(within(items[0]).getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(socialApi.updateComment).toHaveBeenCalledWith(
        session,
        "c1",
        "Edited first comment.",
      ),
    );
    expect(await screen.findByText("Edited first comment.")).toBeInTheDocument();

    // Delete own comment via overflow menu
    await user.click(within(items[0]).getByRole("button", { name: "Comment actions" }));
    await user.click(within(items[0]).getByRole("menuitem", { name: "Delete" }));
    const commentDialog = screen.getByRole("dialog", { name: "Delete comment?" });
    await user.click(
      within(commentDialog).getByRole("button", { name: "Delete comment" }),
    );
    await waitFor(() =>
      expect(socialApi.deleteComment).toHaveBeenCalledWith(session, "c1"),
    );
    await waitFor(() =>
      expect(screen.queryByText("Edited first comment.")).not.toBeInTheDocument(),
    );

    // Edit post via overflow menu
    await user.click(screen.getByRole("button", { name: "Post actions" }));
    await user.click(screen.getByRole("menuitem", { name: "Edit post" }));
    await user.clear(screen.getByLabelText("Title (optional)"));
    await user.type(screen.getByLabelText("Title (optional)"), "Updated Welcome");
    await user.clear(screen.getByLabelText("Post body"));
    await user.type(screen.getByLabelText("Post body"), "Updated body text.");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() =>
      expect(socialApi.updatePost).toHaveBeenCalledWith(session, "p1", {
        title: "Updated Welcome",
        body: "Updated body text.",
      }),
    );
    expect(
      await screen.findByRole("heading", { name: "Updated Welcome" }),
    ).toBeInTheDocument();

    // Delete post via overflow menu navigates back
    await user.click(screen.getByRole("button", { name: "Post actions" }));
    await user.click(screen.getByRole("menuitem", { name: "Delete post" }));
    const postDialog = screen.getByRole("dialog", { name: "Delete post?" });
    await user.click(within(postDialog).getByRole("button", { name: "Delete post" }));
    await waitFor(() =>
      expect(socialApi.deletePost).toHaveBeenCalledWith(session, "p1"),
    );
    expect(
      await screen.findByRole("heading", { name: "General feed destination" }),
    ).toBeInTheDocument();
  });

  it("enforces permission matrix for platform admin, group admin, and ordinary member", async () => {
    const user = userEvent.setup();
    // Platform admin can delete others' post and comments, but cannot edit them
    const adminView = renderDetail({ user: platformAdmin });
    await screen.findByRole("heading", { name: generalPost.title! });
    await user.click(screen.getByRole("button", { name: "Post actions" }));
    expect(screen.queryByRole("menuitem", { name: "Edit post" })).not.toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Delete post" })).toBeInTheDocument();
    const adminCommentItems = screen.getAllByRole("listitem");
    await user.click(
      within(adminCommentItems[0]).getByRole("button", { name: "Comment actions" }),
    );
    expect(
      within(adminCommentItems[0]).queryByRole("menuitem", { name: "Edit" }),
    ).not.toBeInTheDocument();
    expect(
      within(adminCommentItems[0]).getByRole("menuitem", { name: "Delete" }),
    ).toBeInTheDocument();
    adminView.unmount();

    // Group admin can delete others' post & comments in the group, cannot edit others'
    vi.mocked(socialApi.getPost).mockResolvedValue(groupPost);
    vi.mocked(socialApi.getGroup).mockResolvedValue({
      ...groupData,
      my_role: "admin",
    });
    const groupAdminView = renderDetail({ postId: "p2", user: bob });
    await screen.findByRole("heading", { name: groupPost.title! });
    await user.click(screen.getByRole("button", { name: "Post actions" }));
    expect(screen.queryByRole("menuitem", { name: "Edit post" })).not.toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Delete post" })).toBeInTheDocument();
    const groupAdminComments = screen.getAllByRole("listitem");
    await user.click(
      within(groupAdminComments[0]).getByRole("button", { name: "Comment actions" }),
    );
    expect(
      within(groupAdminComments[0]).getByRole("menuitem", { name: "Delete" }),
    ).toBeInTheDocument();
    expect(
      within(groupAdminComments[0]).queryByRole("menuitem", { name: "Edit" }),
    ).not.toBeInTheDocument();
    // Bob is author of comment2 so he can edit it
    await user.click(
      within(groupAdminComments[1]).getByRole("button", { name: "Comment actions" }),
    );
    expect(
      within(groupAdminComments[1]).getByRole("menuitem", { name: "Edit" }),
    ).toBeInTheDocument();
    groupAdminView.unmount();

    // Ordinary member cannot edit/delete Alice's post or comment, but can edit/delete own comment
    vi.mocked(socialApi.getGroup).mockResolvedValue({
      ...groupData,
      my_role: "member",
    });
    renderDetail({ postId: "p2", user: bob });
    await screen.findByRole("heading", { name: groupPost.title! });
    expect(screen.queryByRole("button", { name: "Post actions" })).not.toBeInTheDocument();
    const memberComments = screen.getAllByRole("listitem");
    expect(
      within(memberComments[0]).queryByRole("button", { name: "Comment actions" }),
    ).not.toBeInTheDocument();
    await user.click(
      within(memberComments[1]).getByRole("button", { name: "Comment actions" }),
    );
    expect(
      within(memberComments[1]).getByRole("menuitem", { name: "Edit" }),
    ).toBeInTheDocument();
    expect(
      within(memberComments[1]).getByRole("menuitem", { name: "Delete" }),
    ).toBeInTheDocument();
  });

  it("shows join-to-comment gate for non-members and unlocks commenting immediately after joining", async () => {
    vi.mocked(socialApi.getPost).mockResolvedValue(groupPost);
    vi.mocked(socialApi.getGroup).mockResolvedValue({
      ...groupData,
      my_role: null,
    });

    const user = userEvent.setup();
    const { session } = renderDetail({ postId: "p2", user: bob });

    expect(
      await screen.findByText("Join Morning Runners to comment on this post."),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("Add a comment")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Join group" }));
    await waitFor(() =>
      expect(socialApi.joinGroup).toHaveBeenCalledWith(session, "g1"),
    );

    expect(await screen.findByLabelText("Add a comment")).toBeInTheDocument();
    expect(
      screen.queryByText("Join Morning Runners to comment on this post."),
    ).not.toBeInTheDocument();
  });

  it("subscribes to both post and group targets for group posts and discards view on live group deletion", async () => {
    vi.mocked(socialApi.getPost).mockResolvedValue(groupPost);
    vi.mocked(socialApi.getGroup).mockResolvedValue(groupData);

    const realtime = createMockRealtime();
    renderDetail({ postId: "p2", user: alice, realtime: realtime.client });

    await screen.findByRole("heading", { name: groupPost.title! });

    await waitFor(() => {
      expect(realtime.subscribe).toHaveBeenCalledWith({ kind: "post", id: "p2" });
      expect(realtime.subscribe).toHaveBeenCalledWith({ kind: "group", id: "g1" });
    });

    const callsBeforeDelete = vi.mocked(socialApi.getPost).mock.calls.length;

    act(() => {
      realtime.emit({
        v: 1,
        event_id: "e-group-deleted",
        resource: "group",
        action: "deleted",
        id: "g1",
      });
    });

    expect(
      await screen.findByText("The group containing this post has been deleted."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Back to General feed" }),
    ).toHaveAttribute("href", "/community");

    await new Promise((resolve) => window.setTimeout(resolve, 180));
    expect(vi.mocked(socialApi.getPost).mock.calls.length).toBe(callsBeforeDelete);
  });

  it("discards view immediately on live post deletion without refetching", async () => {
    const realtime = createMockRealtime();
    renderDetail({ postId: "p1", user: alice, realtime: realtime.client });

    await screen.findByRole("heading", { name: generalPost.title! });
    const callsBeforeDelete = vi.mocked(socialApi.getPost).mock.calls.length;

    act(() => {
      realtime.emit({
        v: 1,
        event_id: "e-post-deleted",
        resource: "post",
        action: "deleted",
        id: "p1",
        group_id: null,
      });
    });

    expect(
      await screen.findByText("This post has been deleted."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Back to General feed" }),
    ).toHaveAttribute("href", "/community");

    await new Promise((resolve) => window.setTimeout(resolve, 180));
    expect(vi.mocked(socialApi.getPost).mock.calls.length).toBe(callsBeforeDelete);
  });

  it("renders fallback heading for untitled post and refreshes on live comment events", async () => {
    const untitledPost: SocialPost = {
      ...generalPost,
      title: null,
      comment_count: 1,
    };
    const realtime = createMockRealtime();
    vi.mocked(socialApi.getPost).mockResolvedValue(untitledPost);
    vi.mocked(socialApi.listPostComments).mockResolvedValueOnce({
      items: [comment1],
      next_cursor: null,
    });

    renderDetail({ realtime: realtime.client });

    expect(
      await screen.findByRole("heading", { name: "Post by Alice Author" }),
    ).toBeInTheDocument();

    vi.mocked(socialApi.getPost).mockResolvedValue({
      ...untitledPost,
      comment_count: 2,
    });
    vi.mocked(socialApi.listPostComments).mockResolvedValueOnce({
      items: [comment1, comment2],
      next_cursor: null,
    });

    act(() => {
      realtime.emit({
        v: 1,
        event_id: "e-comment-new",
        resource: "comment",
        action: "created",
        id: "c2",
        post_id: "p1",
        group_id: null,
      });
    });

    expect(await screen.findByText(comment2.body)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Comments (2)" })).toBeInTheDocument();
  });

  it("refetches on live post/comment updated events to show updated post reactions, images, and comment reactions", async () => {
    const sampleImg: PostImage = {
      id: "img-live",
      urls: {
        thumb: "/media/posts/p1/img-live-thumb.webp",
        medium: "/media/posts/p1/img-live-medium.webp",
        large: "/media/posts/p1/img-live-large.webp",
      },
      width: 1200,
      height: 800,
      display_order: 0,
    };

    const realtime = createMockRealtime();
    renderDetail({ realtime: realtime.client });

    expect(
      await screen.findByRole("button", { name: "Like: 3 reactions" }),
    ).toBeInTheDocument();

    vi.mocked(socialApi.getPost).mockResolvedValueOnce({
      ...generalPost,
      reactions: { like: 5, haha: 2 },
      images: [sampleImg],
    });
    vi.mocked(socialApi.listPostComments).mockResolvedValueOnce({
      items: [
        { ...comment1, reactions: { love: 2 }, my_reaction: null },
        comment2,
      ],
      next_cursor: null,
    });

    act(() => {
      realtime.emit({
        v: 1,
        event_id: "e-post-updated",
        resource: "post",
        action: "updated",
        id: "p1",
        group_id: null,
      });
    });

    expect(
      await screen.findByRole("button", { name: "Like: 5 reactions" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Haha: 2 reactions" }),
    ).toBeInTheDocument();
    expect(screen.getByAltText("Photo 1 of 1")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Love: 2 reactions" }),
    ).toBeInTheDocument();

    vi.mocked(socialApi.getPost).mockResolvedValueOnce({
      ...generalPost,
      reactions: { like: 5, haha: 2 },
      images: [sampleImg],
    });
    vi.mocked(socialApi.listPostComments).mockResolvedValueOnce({
      items: [
        { ...comment1, reactions: { love: 2, wow: 1 }, my_reaction: null },
        comment2,
      ],
      next_cursor: null,
    });

    act(() => {
      realtime.emit({
        v: 1,
        event_id: "e-comment-updated",
        resource: "comment",
        action: "updated",
        id: "c1",
        post_id: "p1",
        group_id: null,
      });
    });

    expect(
      await screen.findByRole("button", { name: "Wow: 1 reaction" }),
    ).toBeInTheDocument();
  });

  it("supports reacting to post and comments, and managing post photos in edit mode", async () => {
    const img1: PostImage = {
      id: "img-1",
      urls: {
        thumb: "/media/posts/p1/img-1-thumb.webp",
        medium: "/media/posts/p1/img-1-medium.webp",
        large: "/media/posts/p1/img-1-large.webp",
      },
      width: 1000,
      height: 750,
      display_order: 0,
    };
    const img2: PostImage = {
      id: "img-2",
      urls: {
        thumb: "/media/posts/p1/img-2-thumb.webp",
        medium: "/media/posts/p1/img-2-medium.webp",
        large: "/media/posts/p1/img-2-large.webp",
      },
      width: 1000,
      height: 750,
      display_order: 1,
    };
    const postWithImages: SocialPost = {
      ...generalPost,
      images: [img1, img2],
    };
    vi.mocked(socialApi.getPost).mockResolvedValue(postWithImages);
    vi.mocked(socialApi.setPostReaction).mockResolvedValue({
      ...postWithImages,
      reactions: { like: 3, haha: 1 },
      my_reaction: "haha",
    });
    vi.mocked(socialApi.setCommentReaction).mockResolvedValue({
      ...comment1,
      reactions: { love: 1 },
      my_reaction: "love",
    });
    vi.mocked(socialApi.reorderPostImages).mockResolvedValue([
      { ...img2, display_order: 0 },
      { ...img1, display_order: 1 },
    ]);

    const user = userEvent.setup();
    const { session } = renderDetail();

    await screen.findByRole("heading", { name: generalPost.title! });
    expect(screen.getByAltText("Photo 1 of 2")).toBeInTheDocument();

    // React to post via picker
    const postArticle = screen
      .getByRole("heading", { name: generalPost.title! })
      .closest("article")!;
    await user.click(
      within(postArticle).getByRole("button", { name: "Add reaction" }),
    );
    await user.click(screen.getByRole("menuitemradio", { name: "Haha" }));
    await waitFor(() =>
      expect(socialApi.setPostReaction).toHaveBeenCalledWith(
        session,
        "p1",
        "haha",
      ),
    );
    expect(
      within(postArticle).getByRole("button", {
        name: "Change reaction (Haha)",
      }),
    ).toBeInTheDocument();

    // React to first comment
    const firstComment = screen.getAllByRole("listitem")[0];
    await user.click(
      within(firstComment).getByRole("button", { name: "Add reaction" }),
    );
    await user.click(screen.getByRole("menuitemradio", { name: "Love" }));
    await waitFor(() =>
      expect(socialApi.setCommentReaction).toHaveBeenCalledWith(
        session,
        "c1",
        "love",
      ),
    );

    // Edit post and reorder images
    await user.click(screen.getByRole("button", { name: "Post actions" }));
    await user.click(screen.getByRole("menuitem", { name: "Edit post" }));
    const moveFirstButtons = screen.getAllByRole("button", { name: "Move first" });
    await user.click(moveFirstButtons[1]);
    await waitFor(() =>
      expect(socialApi.reorderPostImages).toHaveBeenCalledWith(session, "p1", [
        "img-2",
        "img-1",
      ]),
    );
  });
});
