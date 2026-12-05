import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthContext, type AuthContextValue } from "../auth/AuthContext";
import type { AuthSession } from "../lib/auth";
import {
  SocialApiError,
  type SocialGroup,
  type SocialMember,
  type SocialPost,
} from "../lib/social";
import {
  SocialRealtimeContext,
  type SocialChangedEvent,
  type SocialRealtimeClient,
} from "../realtime/SocialRealtimeContext";
import * as socialService from "../services/socialService";
import CommunityGroupDetailPage from "./CommunityGroupDetailPage";

vi.mock("../services/messagingService", () => ({
  MESSAGE_READ_EVENT: "messages-read",
  unreadMessageCount: vi.fn().mockResolvedValue(0),
}));

vi.mock("../services/socialService", () => ({
  getGroup: vi.fn(),
  updateGroup: vi.fn(),
  deleteGroup: vi.fn(),
  listGroupMembers: vi.fn(),
  joinGroup: vi.fn(),
  leaveGroup: vi.fn(),
  updateGroupMemberRole: vi.fn(),
  removeGroupMember: vi.fn(),
  transferGroupOwnership: vi.fn(),
  listGroupPosts: vi.fn(),
  listPostComments: vi.fn(),
  createComment: vi.fn(),
  createPost: vi.fn(),
  updatePost: vi.fn(),
  deletePost: vi.fn(),
  setPostReaction: vi.fn(),
  removePostReaction: vi.fn(),
  uploadPostImage: vi.fn(),
  deletePostImage: vi.fn(),
  reorderPostImages: vi.fn(),
}));

const session: AuthSession = {
  user: {
    id: "u1",
    name: "Alice",
    email: "alice@example.com",
    created_at: "2026-01-01T00:00:00Z",
  },
  access_token: "token-1",
  token_type: "Bearer",
  expires_at: "2027-01-01T00:00:00Z",
};

const baseGroup: SocialGroup = {
  id: "g1",
  created_by: "u1",
  name: "Weekend Hikers",
  description: "Trail walks every Saturday.",
  created_at: "2026-10-01T10:00:00Z",
  updated_at: "2026-10-01T10:00:00Z",
  member_count: 3,
  my_role: "owner",
};

const ownerMember: SocialMember = {
  user_id: "u1",
  name: "Alice",
  role: "owner",
  joined_at: "2026-10-01T10:00:00Z",
};

const adminMember: SocialMember = {
  user_id: "u2",
  name: "Bob",
  role: "admin",
  joined_at: "2026-10-02T10:00:00Z",
};

const regularMember: SocialMember = {
  user_id: "u3",
  name: "Carol",
  role: "member",
  joined_at: "2026-10-03T10:00:00Z",
};

const ownPost: SocialPost = {
  id: "p1",
  group_id: "g1",
  author: { id: "u1", name: "Alice" },
  title: "Trail meetup",
  body: "Meet at 8am at the north gate.",
  comment_count: 2,
  reactions: { like: 1 },
  my_reaction: null,
  images: [],
  created_at: "2026-10-05T10:00:00Z",
  updated_at: "2026-10-05T10:00:00Z",
};

const otherPost: SocialPost = {
  id: "p2",
  group_id: "g1",
  author: { id: "u3", name: "Carol" },
  title: null,
  body: "Bringing extra water bottles.",
  comment_count: 1,
  reactions: {},
  my_reaction: null,
  images: [],
  created_at: "2026-10-04T10:00:00Z",
  updated_at: "2026-10-04T10:00:00Z",
};

function createMockRealtime() {
  const eventListeners = new Set<(event: SocialChangedEvent) => void>();
  const client: SocialRealtimeClient = {
    connect: vi.fn(),
    disconnect: vi.fn(),
    subscribe: vi.fn().mockResolvedValue(true),
    unsubscribe: vi.fn().mockResolvedValue(undefined),
    onEvent: (listener) => {
      eventListeners.add(listener);
      return () => eventListeners.delete(listener);
    },
    onResync: () => () => {},
    getStatus: () => "connected",
    onStatusChange: () => () => {},
  };
  const emitEvent = (event: SocialChangedEvent) => {
    for (const listener of eventListeners) {
      listener(event);
    }
  };
  return { client, emitEvent };
}

function renderDetailPage({
  path = "/community/groups/g1",
  signedIn = true,
  realtimeClient = null,
}: {
  path?: string;
  signedIn?: boolean;
  realtimeClient?: SocialRealtimeClient | null;
} = {}) {
  const auth = {
    session: signedIn ? session : null,
    user: signedIn ? session.user : null,
    isAuthenticated: signedIn,
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    updateProfile: vi.fn(),
  } satisfies AuthContextValue;

  return render(
    <AuthContext.Provider value={auth}>
      <SocialRealtimeContext.Provider value={realtimeClient}>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route
              path="/community/groups/:groupId"
              element={<CommunityGroupDetailPage />}
            />
            <Route
              path="/community/groups"
              element={<h1>Groups Directory Route</h1>}
            />
            <Route
              path="/community/posts/:postId"
              element={<h1>Post Detail Route</h1>}
            />
            <Route path="/login" element={<h1>Login Route</h1>} />
          </Routes>
        </MemoryRouter>
      </SocialRealtimeContext.Provider>
    </AuthContext.Provider>,
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(socialService.getGroup).mockResolvedValue(baseGroup);
  vi.mocked(socialService.listGroupPosts).mockResolvedValue({
    items: [ownPost, otherPost],
    next_cursor: null,
  });
  vi.mocked(socialService.listGroupMembers).mockResolvedValue({
    items: [ownerMember, adminMember, regularMember],
    page: 1,
    page_size: 20,
    total: 3,
  });
  vi.mocked(socialService.joinGroup).mockResolvedValue({
    group_id: "g1",
    user_id: "u1",
    role: "member",
    joined_at: "2026-10-10T00:00:00Z",
  });
  vi.mocked(socialService.leaveGroup).mockResolvedValue(undefined);
  vi.mocked(socialService.updateGroup).mockImplementation(async (_s, _id, patch) => ({
    ...baseGroup,
    name: patch.name ?? baseGroup.name,
    description:
      patch.description !== undefined ? patch.description : baseGroup.description,
  }));
  vi.mocked(socialService.deleteGroup).mockResolvedValue(undefined);
  vi.mocked(socialService.listPostComments).mockResolvedValue({
    items: [],
    next_cursor: null,
  });
  vi.mocked(socialService.createComment).mockResolvedValue({
    id: "c-group-new",
    post_id: "p1",
    author: { id: "u1", name: "Alice" },
    body: "See you at the gate!",
    reactions: {},
    my_reaction: null,
    created_at: "2026-10-05T10:15:00Z",
    updated_at: "2026-10-05T10:15:00Z",
  });
  vi.mocked(socialService.createPost).mockResolvedValue({
    id: "p-new",
    group_id: "g1",
    author: { id: "u1", name: "Alice" },
    title: "New trail",
    body: "Let us try Pine Ridge.",
    comment_count: 0,
    reactions: {},
    my_reaction: null,
    images: [],
    created_at: "2026-10-06T10:00:00Z",
    updated_at: "2026-10-06T10:00:00Z",
  });
  vi.mocked(socialService.updatePost).mockImplementation(async (_s, _id, patch) => ({
    ...ownPost,
    title: patch.title !== undefined ? patch.title : ownPost.title,
    body: patch.body ?? ownPost.body,
    updated_at: "2026-10-05T11:00:00Z",
  }));
  vi.mocked(socialService.deletePost).mockResolvedValue(undefined);
  vi.mocked(socialService.updateGroupMemberRole).mockImplementation(
    async (_s, groupId, userId, role) => ({
      group_id: groupId,
      user_id: userId,
      role,
      joined_at: "2026-10-03T10:00:00Z",
    }),
  );
  vi.mocked(socialService.removeGroupMember).mockResolvedValue(undefined);
  vi.mocked(socialService.transferGroupOwnership).mockResolvedValue({
    ...baseGroup,
    my_role: "admin",
  });
});

describe("CommunityGroupDetailPage", () => {
  it("renders signed-out view without fetching", () => {
    renderDetailPage({ signedIn: false });
    expect(
      screen.getByRole("heading", { name: "Community group" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/login",
    );
    expect(socialService.getGroup).not.toHaveBeenCalled();
  });

  it("shows non-member read-only view and allows joining the group", async () => {
    const user = userEvent.setup();
    vi.mocked(socialService.getGroup)
      .mockResolvedValueOnce({ ...baseGroup, my_role: null })
      .mockResolvedValueOnce({ ...baseGroup, my_role: "member", member_count: 4 });

    renderDetailPage();
    await screen.findByRole("heading", { name: "Weekend Hikers" });
    expect(
      screen.getByText("Join this group to publish posts and comment."),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Start a post/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Edit group" }),
    ).not.toBeInTheDocument();

    const joinButtons = screen.getAllByRole("button", { name: "Join group" });
    await user.click(joinButtons[0]);

    await waitFor(() =>
      expect(socialService.joinGroup).toHaveBeenCalledWith(session, "g1"),
    );
    expect(
      await screen.findByRole("button", { name: /Start a post/i }),
    ).toBeInTheDocument();
  });

  it("allows members to leave and shows owner leave guidance", async () => {
    const user = userEvent.setup();
    vi.mocked(socialService.getGroup)
      .mockResolvedValueOnce({ ...baseGroup, my_role: "member" })
      .mockResolvedValueOnce({ ...baseGroup, my_role: null, member_count: 2 });

    const { unmount } = renderDetailPage();
    await screen.findByRole("heading", { name: "Weekend Hikers" });
    await user.click(screen.getByRole("button", { name: "Leave group" }));
    await waitFor(() =>
      expect(socialService.leaveGroup).toHaveBeenCalledWith(session, "g1"),
    );
    unmount();

    vi.mocked(socialService.getGroup).mockResolvedValue(baseGroup);
    renderDetailPage();
    await screen.findByRole("heading", { name: "Weekend Hikers" });
    expect(
      screen.getByText("Transfer ownership to another member before leaving."),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Leave group" }),
    ).not.toBeInTheDocument();
  });

  it("allows owner/admin to edit group and owner to delete group with confirmation", async () => {
    const user = userEvent.setup();
    renderDetailPage();
    await screen.findByRole("heading", { name: "Weekend Hikers" });

    await user.click(screen.getByRole("button", { name: "Edit group" }));
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Make a change before saving.",
    );

    const nameInput = screen.getByLabelText("Group name");
    await user.clear(nameInput);
    await user.type(nameInput, "Alpine Hikers");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() =>
      expect(socialService.updateGroup).toHaveBeenCalledWith(session, "g1", {
        name: "Alpine Hikers",
      }),
    );
    expect(
      await screen.findByRole("heading", { name: "Alpine Hikers" }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Delete group" }));
    let dialog = screen.getByRole("dialog", { name: "Delete group?" });
    expect(dialog).toHaveTextContent("memberships, posts, and comments");
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(socialService.deleteGroup).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Delete group" }));
    dialog = screen.getByRole("dialog", { name: "Delete group?" });
    await user.click(
      within(dialog).getByRole("button", { name: "Delete group" }),
    );
    await waitFor(() =>
      expect(socialService.deleteGroup).toHaveBeenCalledWith(session, "g1"),
    );
    expect(
      await screen.findByRole("heading", { name: "Groups Directory Route" }),
    ).toBeInTheDocument();
  });

  it("publishes, edits, deletes posts, and loads older posts via keyset cursor", async () => {
    const user = userEvent.setup();
    vi.mocked(socialService.listGroupPosts)
      .mockResolvedValueOnce({
        items: [ownPost, otherPost],
        next_cursor: "cursor-1",
      })
      .mockResolvedValueOnce({
        items: [
          otherPost,
          {
            id: "p3",
            group_id: "g1",
            author: { id: "u2", name: "Bob" },
            title: "Older hike",
            body: "<script>alert(1)</script>",
            comment_count: 0,
            reactions: {},
            my_reaction: null,
            images: [],
            created_at: "2026-10-01T09:00:00Z",
            updated_at: "2026-10-01T09:00:00Z",
          },
        ],
        next_cursor: null,
      });

    renderDetailPage();
    await screen.findByText("Meet at 8am at the north gate.");
    expect(
      screen.getByRole("link", { name: "2 comments" }),
    ).toHaveAttribute("href", "/community/posts/p1");

    // Publish new post via composer modal
    await user.click(screen.getByRole("button", { name: /Start a post/i }));
    const composerDialog = screen.getByRole("dialog", { name: "New group post" });
    await user.type(within(composerDialog).getByLabelText("Title (optional)"), "New trail");
    await user.type(
      within(composerDialog).getByLabelText("Post body"),
      "Let us try Pine Ridge.",
    );
    await user.click(within(composerDialog).getByRole("button", { name: "Publish post" }));
    await waitFor(() =>
      expect(socialService.createPost).toHaveBeenCalledWith(session, {
        title: "New trail",
        body: "Let us try Pine Ridge.",
        group_id: "g1",
      }),
    );
    expect(
      await screen.findByText("Let us try Pine Ridge."),
    ).toBeInTheDocument();

    // Edit own post inline via overflow menu
    const ownPostCard = screen
      .getByText("Meet at 8am at the north gate.")
      .closest("article")!;
    await user.click(within(ownPostCard).getByRole("button", { name: "Post actions" }));
    await user.click(within(ownPostCard).getByRole("menuitem", { name: "Edit" }));
    const editBody = within(ownPostCard).getByLabelText("Post body");
    await user.clear(editBody);
    await user.type(editBody, "Meet at 9am instead.");
    await user.click(
      within(ownPostCard).getByRole("button", { name: "Save changes" }),
    );
    await waitFor(() =>
      expect(socialService.updatePost).toHaveBeenCalledWith(session, "p1", {
        body: "Meet at 9am instead.",
      }),
    );
    expect(
      await screen.findByText("Meet at 9am instead."),
    ).toBeInTheDocument();

    // Owner can delete another member's post via overflow menu (but cannot edit it)
    const otherPostCard = screen
      .getByText("Bringing extra water bottles.")
      .closest("article")!;
    await user.click(within(otherPostCard).getByRole("button", { name: "Post actions" }));
    expect(
      within(otherPostCard).queryByRole("menuitem", { name: "Edit" }),
    ).not.toBeInTheDocument();
    await user.click(
      within(otherPostCard).getByRole("menuitem", { name: "Delete" }),
    );
    const deleteDialog = screen.getByRole("dialog", { name: "Delete post?" });
    await user.click(
      within(deleteDialog).getByRole("button", { name: "Delete post" }),
    );
    await waitFor(() =>
      expect(socialService.deletePost).toHaveBeenCalledWith(session, "p2"),
    );

    // Load older posts via Load more fallback with deduplication & plain text rendering
    await user.click(screen.getByRole("button", { name: "Load more" }));
    await waitFor(() =>
      expect(socialService.listGroupPosts).toHaveBeenLastCalledWith(
        session,
        "g1",
        { before: "cursor-1", limit: 20 },
      ),
    );
    expect(
      await screen.findByText("<script>alert(1)</script>"),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Load more" }),
    ).not.toBeInTheDocument();
  });

  it("supports member role management, removal, ownership transfer, and pagination", async () => {
    const user = userEvent.setup();
    vi.mocked(socialService.listGroupMembers)
      .mockResolvedValueOnce({
        items: [ownerMember, adminMember, regularMember],
        page: 1,
        page_size: 20,
        total: 25,
      })
      .mockResolvedValue({
        items: [ownerMember, adminMember, regularMember],
        page: 1,
        page_size: 20,
        total: 24,
      });

    renderDetailPage();
    await screen.findByRole("heading", { name: "Weekend Hikers" });

    await user.click(screen.getByRole("tab", { name: "Members" }));
    expect(screen.getByText("(You)")).toBeInTheDocument();
    expect(screen.getByText(/Page 1 of 2/)).toBeInTheDocument();

    // Promote Carol to admin
    const carolRow = screen.getByText("Carol").closest("li")!;
    await user.click(
      within(carolRow).getByRole("button", { name: "Make admin" }),
    );
    await waitFor(() =>
      expect(socialService.updateGroupMemberRole).toHaveBeenCalledWith(
        session,
        "g1",
        "u3",
        "admin",
      ),
    );
    expect(
      await within(carolRow).findByRole("button", { name: "Demote to member" }),
    ).toBeInTheDocument();

    // Demote Bob to member
    const bobRow = screen.getByText("Bob").closest("li")!;
    await user.click(
      within(bobRow).getByRole("button", { name: "Demote to member" }),
    );
    await waitFor(() =>
      expect(socialService.updateGroupMemberRole).toHaveBeenCalledWith(
        session,
        "g1",
        "u2",
        "member",
      ),
    );

    // Remove Carol with confirmation
    await user.click(within(carolRow).getByRole("button", { name: "Remove" }));
    const removeDialog = screen.getByRole("dialog", { name: "Remove member?" });
    await user.click(
      within(removeDialog).getByRole("button", { name: "Remove member" }),
    );
    await waitFor(() =>
      expect(socialService.removeGroupMember).toHaveBeenCalledWith(
        session,
        "g1",
        "u3",
      ),
    );

    // Transfer ownership to Bob with confirmation
    const bobRowAfter = screen.getByText("Bob").closest("li")!;
    await user.click(
      within(bobRowAfter).getByRole("button", { name: "Transfer ownership" }),
    );
    const transferDialog = screen.getByRole("dialog", {
      name: "Transfer ownership?",
    });
    expect(transferDialog).toHaveTextContent(
      "You will become an admin and Bob will become the group owner.",
    );
    await user.click(
      within(transferDialog).getByRole("button", {
        name: "Transfer ownership",
      }),
    );
    await waitFor(() =>
      expect(socialService.transferGroupOwnership).toHaveBeenCalledWith(
        session,
        "g1",
        "u2",
      ),
    );
  });

  it("enforces admin vs member permissions in the Members tab", async () => {
    const user = userEvent.setup();
    vi.mocked(socialService.getGroup).mockResolvedValue({
      ...baseGroup,
      my_role: "admin",
    });
    vi.mocked(socialService.listGroupMembers).mockResolvedValue({
      items: [
        { ...ownerMember, user_id: "u9", name: "Owner User" },
        { ...adminMember, user_id: "u1", name: "Alice" },
        { ...adminMember, user_id: "u2", name: "Other Admin" },
        regularMember,
      ],
      page: 1,
      page_size: 20,
      total: 4,
    });

    renderDetailPage();
    await screen.findByRole("heading", { name: "Weekend Hikers" });
    expect(
      screen.getByRole("button", { name: "Edit group" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Delete group" }),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "Members" }));

    const ownerRow = screen.getByText("Owner User").closest("li")!;
    expect(within(ownerRow).queryByRole("button")).not.toBeInTheDocument();

    const otherAdminRow = screen.getByText("Other Admin").closest("li")!;
    expect(within(otherAdminRow).queryByRole("button")).not.toBeInTheDocument();

    const carolRow = screen.getByText("Carol").closest("li")!;
    expect(
      within(carolRow).getByRole("button", { name: "Remove" }),
    ).toBeInTheDocument();
    expect(
      within(carolRow).queryByRole("button", { name: "Make admin" }),
    ).not.toBeInTheDocument();
    expect(
      within(carolRow).queryByRole("button", { name: "Transfer ownership" }),
    ).not.toBeInTheDocument();
  });

  it("renders 404 group not found state with link back to directory", async () => {
    vi.mocked(socialService.getGroup).mockRejectedValue(
      new SocialApiError("Group was not found.", 404, "not_found"),
    );

    renderDetailPage();
    expect(
      await screen.findByRole("heading", { name: "Group not found" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Browse community groups" }),
    ).toHaveAttribute("href", "/community/groups");
  });

  it("renders 401 session expired alert with sign in link and surfaces 403/409 action errors", async () => {
    const user = userEvent.setup();
    vi.mocked(socialService.getGroup).mockRejectedValueOnce(
      new SocialApiError("Unauthorized", 401, "auth"),
    );

    const { unmount } = renderDetailPage();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Your session has expired",
    );
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/login",
    );
    unmount();

    vi.mocked(socialService.getGroup).mockResolvedValue(baseGroup);
    vi.mocked(socialService.updateGroupMemberRole).mockRejectedValueOnce(
      new SocialApiError("Use ownership transfer.", 409, "conflict"),
    );
    renderDetailPage();
    await screen.findByRole("heading", { name: "Weekend Hikers" });
    await user.click(screen.getByRole("tab", { name: "Members" }));
    const carolRow = screen.getByText("Carol").closest("li")!;
    await user.click(
      within(carolRow).getByRole("button", { name: "Make admin" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Use ownership transfer.",
    );
  });

  it("hides moderation controls from regular members and supports keyboard tab navigation", async () => {
    const user = userEvent.setup();
    vi.mocked(socialService.getGroup).mockResolvedValue({
      ...baseGroup,
      my_role: "member",
    });

    renderDetailPage();
    await screen.findByRole("heading", { name: "Weekend Hikers" });

    const postsTab = screen.getByRole("tab", { name: "Posts" });
    postsTab.focus();
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "Members" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    const carolRow = screen.getByText("Carol").closest("li")!;
    expect(within(carolRow).queryByRole("button")).not.toBeInTheDocument();
  });

  it("immediately marks group deleted on live group deletion event without refetching", async () => {
    const realtime = createMockRealtime();
    renderDetailPage({ realtimeClient: realtime.client });

    await screen.findByRole("heading", { name: "Weekend Hikers" });
    expect(realtime.client.subscribe).toHaveBeenCalledWith({
      kind: "group",
      id: "g1",
    });
    const callsBeforeDelete = vi.mocked(socialService.getGroup).mock.calls
      .length;

    act(() => {
      realtime.emitEvent({
        v: 1,
        event_id: "ev-del",
        resource: "group",
        action: "deleted",
        id: "g1",
      });
    });

    expect(
      await screen.findByRole("heading", { name: "Group deleted" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Browse community groups" }),
    ).toHaveAttribute("href", "/community/groups");

    await new Promise((resolve) => setTimeout(resolve, 180));
    expect(vi.mocked(socialService.getGroup).mock.calls.length).toBe(
      callsBeforeDelete,
    );
  });

  it("allows reacting to group posts and shows a clear 403 error for non-members", async () => {
    vi.mocked(socialService.setPostReaction)
      .mockResolvedValueOnce({
        ...ownPost,
        reactions: { like: 2 },
        my_reaction: "like",
      })
      .mockRejectedValueOnce(
        new SocialApiError("Group membership is required.", 403, "forbidden"),
      );

    const user = userEvent.setup();
    renderDetailPage();
    await screen.findByText("Meet at 8am at the north gate.");

    const firstLikePill = screen.getByRole("button", {
      name: "Like: 1 reaction",
    });
    await user.click(firstLikePill);
    await waitFor(() =>
      expect(socialService.setPostReaction).toHaveBeenCalledWith(
        session,
        "p1",
        "like",
      ),
    );
    expect(
      screen.getByRole("button", { name: "Like: 2 reactions, selected" }),
    ).toHaveAttribute("aria-pressed", "true");

    const secondPostCard = screen
      .getByText("Bringing extra water bottles.")
      .closest("article")!;
    await user.click(
      within(secondPostCard).getByRole("button", { name: "Add reaction" }),
    );
    await user.click(screen.getByRole("menuitemradio", { name: "Love" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Join this group to react to posts.",
    );
    expect(
      within(secondPostCard).getByRole("button", { name: "Add reaction" }),
    ).toBeInTheDocument();
  });
});
