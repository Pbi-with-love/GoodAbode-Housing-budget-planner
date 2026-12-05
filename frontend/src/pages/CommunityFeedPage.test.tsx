import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthContext, type AuthContextValue } from "../auth/AuthContext";
import type { AuthSession, AuthUser } from "../lib/auth";
import {
  SocialApiError,
  type PostImage,
  type SocialPost,
} from "../lib/social";
import {
  SocialRealtimeContext,
  type SocialChangedEvent,
  type SocialRealtimeClient,
  type SocialTarget,
} from "../realtime/SocialRealtimeContext";
import * as socialApi from "../services/socialService";
import CommunityFeedPage from "./CommunityFeedPage";

vi.mock("../services/messagingService", () => ({
  MESSAGE_READ_EVENT: "messages-read",
  unreadMessageCount: vi.fn().mockResolvedValue(0),
}));

vi.mock("../services/socialService", () => ({
  listGeneralPosts: vi.fn(),
  listMyPosts: vi.fn(),
  listMyGroups: vi.fn(),
  createPost: vi.fn(),
  updatePost: vi.fn(),
  deletePost: vi.fn(),
  listPostComments: vi.fn(),
  createComment: vi.fn(),
  setPostReaction: vi.fn(),
  removePostReaction: vi.fn(),
  uploadPostImage: vi.fn(),
  deletePostImage: vi.fn(),
  reorderPostImages: vi.fn(),
}));

const alice: AuthUser = {
  id: "u1",
  name: "Alice Tenant",
  email: "alice@example.com",
  created_at: "2026-01-01T00:00:00Z",
  role: "tenant",
};

const adminUser: AuthUser = {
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

const post1: SocialPost = {
  id: "p1",
  group_id: null,
  author: { id: "u1", name: "Alice Tenant" },
  title: "Neighborhood Coffee Meetup",
  body: "Anyone up for coffee this Saturday?",
  comment_count: 1,
  reactions: { like: 2 },
  my_reaction: null,
  images: [],
  created_at: "2026-11-30T10:00:00Z",
  updated_at: "2026-11-30T10:00:00Z",
};

const post2: SocialPost = {
  id: "p2",
  group_id: null,
  author: { id: "u2", name: "Bob Neighbor" },
  title: null,
  body: "Found keys near Oak Street.",
  comment_count: 3,
  reactions: {},
  my_reaction: null,
  images: [],
  created_at: "2026-11-29T09:00:00Z",
  updated_at: "2026-11-29T11:00:00Z",
};

const groupPost: SocialPost = {
  id: "p3",
  group_id: "g1",
  author: { id: "u1", name: "Alice Tenant" },
  title: "Sunday Run Route",
  body: "Meeting at the park fountain at 8am.",
  comment_count: 0,
  reactions: { love: 1 },
  my_reaction: "love",
  images: [],
  created_at: "2026-11-28T08:00:00Z",
  updated_at: "2026-11-28T08:00:00Z",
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

function renderFeed({
  mine = false,
  signedIn = true,
  user = alice,
  realtime = null,
}: {
  mine?: boolean;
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

  const initialPath = mine ? "/community/my-posts" : "/community";

  return {
    session,
    ...render(
      <AuthContext.Provider value={auth}>
        <SocialRealtimeContext.Provider value={realtime}>
          <MemoryRouter initialEntries={[initialPath]}>
            <Routes>
              <Route path="/community" element={<CommunityFeedPage />} />
              <Route
                path="/community/my-posts"
                element={<CommunityFeedPage mine />}
              />
              <Route path="/community/posts/:postId" element={<h1>Post detail</h1>} />
              <Route path="/community/groups/:groupId" element={<h1>Group detail</h1>} />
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
  vi.mocked(socialApi.listGeneralPosts).mockResolvedValue({
    items: [post1, post2],
    next_cursor: null,
  });
  vi.mocked(socialApi.listMyPosts).mockResolvedValue({
    items: [post1, groupPost],
    next_cursor: null,
  });
  vi.mocked(socialApi.listMyGroups).mockResolvedValue({
    items: [],
    page: 1,
    page_size: 6,
    total: 0,
  });
  vi.mocked(socialApi.listPostComments).mockResolvedValue({
    items: [],
    next_cursor: null,
  });
  vi.mocked(socialApi.createComment).mockResolvedValue({
    id: "c-new",
    post_id: "p1",
    author: { id: "u1", name: "Alice Tenant" },
    body: "Count me in!",
    reactions: {},
    my_reaction: null,
    created_at: "2026-12-01T12:00:00Z",
    updated_at: "2026-12-01T12:00:00Z",
  });
  vi.mocked(socialApi.createPost).mockResolvedValue({
    id: "p-new",
    group_id: null,
    author: { id: "u1", name: "Alice Tenant" },
    title: "New Tip",
    body: "Recycling pickup moved to Friday.",
    comment_count: 0,
    reactions: {},
    my_reaction: null,
    images: [],
    created_at: "2026-12-01T10:00:00Z",
    updated_at: "2026-12-01T10:00:00Z",
  });
  vi.mocked(socialApi.updatePost).mockResolvedValue({
    ...post1,
    title: "Updated Coffee Meetup",
    body: "Changed to Sunday morning!",
    updated_at: "2026-12-01T11:00:00Z",
  });
  vi.mocked(socialApi.deletePost).mockResolvedValue();
  vi.mocked(socialApi.setPostReaction).mockResolvedValue({
    ...post1,
    reactions: { like: 2, love: 1 },
    my_reaction: "love",
  });
  vi.mocked(socialApi.removePostReaction).mockResolvedValue();
});

describe("CommunityFeedPage", () => {
  it.each([false, true])("renders the tab bar directly in the shared main (mine=%s)", (mine) => {
    renderFeed({ mine });
    expect(screen.getByRole("navigation", { name: "Community sections" }).parentElement).toHaveClass(
      "community-main",
    );
  });

  it.each([false, true])("uses the same column + rail layout on every feed (mine=%s)", async (mine) => {
    const { container } = renderFeed({ mine });
    expect(
      await screen.findByRole("complementary", { name: "Groups you joined" }),
    ).toBeInTheDocument();
    expect(container.querySelector(".community-feed__shell")).toHaveClass(
      "community-feed__shell--with-rail",
    );
  });

  it("renders signed-out guard without fetching for general feed and my posts", () => {
    const first = renderFeed({ signedIn: false, mine: false });
    expect(screen.getByRole("heading", { name: "Community feed" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login");
    expect(socialApi.listGeneralPosts).not.toHaveBeenCalled();
    first.unmount();

    renderFeed({ signedIn: false, mine: true });
    expect(screen.getByRole("heading", { name: "My posts" })).toBeInTheDocument();
    expect(socialApi.listMyPosts).not.toHaveBeenCalled();
  });

  it("loads general feed posts, shows edited marker, comment counts, and renders plain text safely", async () => {
    vi.mocked(socialApi.listGeneralPosts).mockResolvedValue({
      items: [
        post1,
        {
          ...post2,
          body: '<img src=x onerror="alert(1)">',
        },
      ],
      next_cursor: null,
    });

    renderFeed();

    expect(
      await screen.findByRole("link", { name: "Neighborhood Coffee Meetup" }),
    ).toHaveAttribute("href", "/community/posts/p1");
    expect(screen.getByRole("link", { name: "1 comment" })).toHaveAttribute(
      "href",
      "/community/posts/p1",
    );
    expect(screen.getByRole("link", { name: "3 comments" })).toHaveAttribute(
      "href",
      "/community/posts/p2",
    );
    expect(screen.getByText("(edited)")).toBeInTheDocument();
    expect(screen.getByText('<img src=x onerror="alert(1)">')).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("creates a new general post via the composer modal and prepends it to the feed", async () => {
    const user = userEvent.setup();
    const { session } = renderFeed();
    await screen.findByText(post1.body);

    // Composer is collapsed by default so posts appear immediately
    expect(screen.queryByRole("dialog", { name: "Create a post" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Start a post…" }));

    const dialog = screen.getByRole("dialog", { name: "Create a post" });
    await user.type(within(dialog).getByLabelText("Title (optional)"), "New Tip");
    await user.type(
      within(dialog).getByLabelText("Post body"),
      "Recycling pickup moved to Friday.",
    );
    await user.click(within(dialog).getByRole("button", { name: "Publish post" }));

    await waitFor(() =>
      expect(socialApi.createPost).toHaveBeenCalledWith(session, {
        title: "New Tip",
        body: "Recycling pickup moved to Friday.",
      }),
    );
    expect(await screen.findByText("Recycling pickup moved to Friday.")).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Create a post" })).not.toBeInTheDocument();
  });

  it("allows author to inline edit their post via overflow menu and hides menu for other users' posts", async () => {
    const user = userEvent.setup();
    const { session } = renderFeed();
    await screen.findByText(post1.body);

    const cards = screen.getAllByRole("article");
    expect(within(cards[0]).getByRole("button", { name: "Post actions" })).toBeInTheDocument();
    expect(within(cards[1]).queryByRole("button", { name: "Post actions" })).not.toBeInTheDocument();

    await user.click(within(cards[0]).getByRole("button", { name: "Post actions" }));
    await user.click(within(cards[0]).getByRole("menuitem", { name: "Edit" }));
    const editTitle = within(cards[0]).getByLabelText("Title (optional)");
    const editBody = within(cards[0]).getByLabelText("Post body");

    await user.clear(editTitle);
    await user.type(editTitle, "Updated Coffee Meetup");
    await user.clear(editBody);
    await user.type(editBody, "Changed to Sunday morning!");
    await user.click(within(cards[0]).getByRole("button", { name: "Save changes" }));

    await waitFor(() =>
      expect(socialApi.updatePost).toHaveBeenCalledWith(session, "p1", {
        title: "Updated Coffee Meetup",
        body: "Changed to Sunday morning!",
      }),
    );
    expect(await screen.findByText("Changed to Sunday morning!")).toBeInTheDocument();
  });

  it("confirms post deletion via overflow menu before calling deletePost and allows platform admins to delete any post", async () => {
    const user = userEvent.setup();
    const { session } = renderFeed({ user: adminUser });
    await screen.findByText(post2.body);

    const cards = screen.getAllByRole("article");
    await user.click(within(cards[1]).getByRole("button", { name: "Post actions" }));
    await user.click(within(cards[1]).getByRole("menuitem", { name: "Delete" }));

    let dialog = screen.getByRole("dialog", { name: "Delete post?" });
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(socialApi.deletePost).not.toHaveBeenCalled();

    await user.click(within(cards[1]).getByRole("button", { name: "Post actions" }));
    await user.click(within(cards[1]).getByRole("menuitem", { name: "Delete" }));
    dialog = screen.getByRole("dialog", { name: "Delete post?" });
    await user.click(within(dialog).getByRole("button", { name: "Delete post" }));

    await waitFor(() =>
      expect(socialApi.deletePost).toHaveBeenCalledWith(session, "p2"),
    );
    await waitFor(() =>
      expect(screen.queryByText(post2.body)).not.toBeInTheDocument(),
    );
  });

  it("paginates older posts via Load more fallback and IntersectionObserver sentinel with deduplication", async () => {
    const olderPost: SocialPost = {
      id: "p0",
      group_id: null,
      author: { id: "u3", name: "Carol" },
      title: "Earlier Post",
      body: "Older neighborhood update.",
      comment_count: 0,
      reactions: {},
      my_reaction: null,
      images: [],
      created_at: "2026-11-25T10:00:00Z",
      updated_at: "2026-11-25T10:00:00Z",
    };

    vi.mocked(socialApi.listGeneralPosts)
      .mockResolvedValueOnce({ items: [post1], next_cursor: "cursor-1" })
      .mockResolvedValueOnce({ items: [post1, olderPost], next_cursor: null });

    const user = userEvent.setup();
    const { session } = renderFeed();

    const feedEl = await screen.findByRole("feed", { name: "Community posts" });
    expect(feedEl).toHaveAttribute("aria-busy", "false");
    const firstCard = within(feedEl).getAllByRole("article")[0];
    expect(firstCard).toHaveAttribute("aria-posinset", "1");
    expect(firstCard).toHaveAttribute("aria-setsize", "-1");

    const loadMore = await screen.findByRole("button", {
      name: "Load more",
    });
    await user.click(loadMore);

    await waitFor(() =>
      expect(socialApi.listGeneralPosts).toHaveBeenNthCalledWith(2, session, {
        before: "cursor-1",
        limit: 20,
      }),
    );
    expect(await screen.findByText("Older neighborhood update.")).toBeInTheDocument();
    expect(screen.getAllByText(post1.body)).toHaveLength(1);
    expect(
      screen.queryByRole("button", { name: "Load more" }),
    ).not.toBeInTheDocument();
    expect(screen.getByText("1 more post loaded.")).toBeInTheDocument();
  });

  it("auto-loads older posts when the IntersectionObserver sentinel intersects", async () => {
    const olderPost: SocialPost = {
      id: "p-auto",
      group_id: null,
      author: { id: "u3", name: "Carol" },
      title: "Auto Loaded",
      body: "Loaded via infinite scroll sentinel.",
      comment_count: 0,
      reactions: {},
      my_reaction: null,
      images: [],
      created_at: "2026-11-24T10:00:00Z",
      updated_at: "2026-11-24T10:00:00Z",
    };

    let ioCallback: IntersectionObserverCallback | null = null;
    let ioOptions: IntersectionObserverInit | undefined;
    const observe = vi.fn();
    const disconnect = vi.fn();
    class MockIntersectionObserver {
      constructor(cb: IntersectionObserverCallback, options?: IntersectionObserverInit) {
        ioCallback = cb;
        ioOptions = options;
      }
      observe = observe;
      disconnect = disconnect;
      unobserve = vi.fn();
      takeRecords = () => [];
      root = null;
      rootMargin = "";
      thresholds = [];
    }
    vi.stubGlobal("IntersectionObserver", MockIntersectionObserver);

    try {
      vi.mocked(socialApi.listGeneralPosts)
        .mockResolvedValueOnce({ items: [post1], next_cursor: "cursor-io" })
        .mockResolvedValueOnce({ items: [olderPost], next_cursor: null });

      renderFeed();
      await screen.findByText(post1.body);
      expect(observe).toHaveBeenCalled();
      expect(ioOptions?.rootMargin).toBe("400px 0px");

      act(() => {
        ioCallback?.(
          [{ isIntersecting: true } as IntersectionObserverEntry],
          {} as IntersectionObserver,
        );
      });

      expect(
        await screen.findByText("Loaded via infinite scroll sentinel."),
      ).toBeInTheDocument();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("shows an 'N new posts' pill on general realtime post:created events without jumping the list, and ignores group-scoped events", async () => {
    const realtime = createMockRealtime();
    const user = userEvent.setup();
    renderFeed({ realtime: realtime.client });

    await screen.findByText(post1.body);
    expect(realtime.subscribe).toHaveBeenCalledWith({ kind: "feed" });
    expect(socialApi.listGeneralPosts).toHaveBeenCalledTimes(1);

    // Group-scoped event is ignored
    act(() => {
      realtime.emit({
        v: 1,
        event_id: "e1",
        resource: "post",
        action: "created",
        id: "p-group",
        group_id: "g1",
      });
    });

    await new Promise((resolve) => window.setTimeout(resolve, 180));
    expect(socialApi.listGeneralPosts).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: /^\d+ new posts?$/i })).not.toBeInTheDocument();

    const freshPost: SocialPost = {
      ...post1,
      id: "p-live",
      title: "Live Post",
      body: "Arrived via socket hint.",
    };
    vi.mocked(socialApi.listGeneralPosts).mockResolvedValueOnce({
      items: [freshPost, post1],
      next_cursor: null,
    });

    act(() => {
      realtime.emit({
        v: 1,
        event_id: "e2",
        resource: "post",
        action: "created",
        id: "p-live",
        group_id: null,
      });
    });

    // Shows pill instead of immediately prepending & jumping
    const pill = await screen.findByRole("button", { name: "1 new post" });
    expect(screen.queryByText("Arrived via socket hint.")).not.toBeInTheDocument();
    expect(socialApi.listGeneralPosts).toHaveBeenCalledTimes(1);

    await user.click(pill);
    expect(await screen.findByText("Arrived via socket hint.")).toBeInTheDocument();
    expect(socialApi.listGeneralPosts).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("button", { name: /^\d+ new posts?$/i })).not.toBeInTheDocument();
  });

  it("preserves already-loaded older posts when clicking the new-posts pill", async () => {
    const olderPost: SocialPost = {
      id: "p0",
      group_id: null,
      author: { id: "u3", name: "Carol" },
      title: "Older Post",
      body: "Older post body stays visible.",
      comment_count: 0,
      reactions: {},
      my_reaction: null,
      images: [],
      created_at: "2026-11-20T10:00:00Z",
      updated_at: "2026-11-20T10:00:00Z",
    };
    const newerPost: SocialPost = {
      id: "p-newest",
      group_id: null,
      author: { id: "u2", name: "Bob" },
      title: "Brand New Post",
      body: "Just published live.",
      comment_count: 0,
      reactions: {},
      my_reaction: null,
      images: [],
      created_at: "2026-12-05T10:00:00Z",
      updated_at: "2026-12-05T10:00:00Z",
    };

    vi.mocked(socialApi.listGeneralPosts)
      .mockResolvedValueOnce({ items: [post1], next_cursor: "cursor-1" })
      .mockResolvedValueOnce({ items: [olderPost], next_cursor: null })
      .mockResolvedValueOnce({ items: [newerPost, post1], next_cursor: "cursor-1" });

    const realtime = createMockRealtime();
    const user = userEvent.setup();
    renderFeed({ realtime: realtime.client });

    await user.click(await screen.findByRole("button", { name: "Load more" }));
    expect(await screen.findByText("Older post body stays visible.")).toBeInTheDocument();

    act(() => {
      realtime.emit({
        v: 1,
        event_id: "e-new",
        resource: "post",
        action: "created",
        id: "p-newest",
        group_id: null,
      });
    });

    await user.click(await screen.findByRole("button", { name: "1 new post" }));

    expect(await screen.findByText("Just published live.")).toBeInTheDocument();
    expect(screen.getByText("Older post body stays visible.")).toBeInTheDocument();
  });

  it("handles 401 session expired and 403/404 errors with Retry", async () => {
    vi.mocked(socialApi.listGeneralPosts).mockRejectedValueOnce(
      new SocialApiError("Unauthorized", 401, "unauthorized"),
    );

    const first = renderFeed();
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("session has expired");
    expect(within(alert).getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/login",
    );
    first.unmount();

    vi.mocked(socialApi.listGeneralPosts)
      .mockRejectedValueOnce(new SocialApiError("Service unavailable", 404, "not_found"))
      .mockResolvedValueOnce({ items: [post1], next_cursor: null });

    const user = userEvent.setup();
    renderFeed();
    expect(await screen.findByRole("alert")).toHaveTextContent("Service unavailable");
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText(post1.body)).toBeInTheDocument();
  });

  it("renders My posts mode with group links, general badge, 403 edit feedback, and group deletion live refresh", async () => {
    const realtime = createMockRealtime();
    const user = userEvent.setup();
    renderFeed({ mine: true, realtime: realtime.client });

    expect(await screen.findByText(groupPost.body)).toBeInTheDocument();
    expect(socialApi.listMyPosts).toHaveBeenCalledTimes(1);
    expect(socialApi.listGeneralPosts).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Publish post" })).not.toBeInTheDocument();

    const cards = screen.getAllByRole("article");
    expect(within(cards[0]).getByText("General feed")).toBeInTheDocument();
    expect(within(cards[1]).getByRole("link", { name: "View group" })).toHaveAttribute(
      "href",
      "/community/groups/g1",
    );

    vi.mocked(socialApi.updatePost).mockRejectedValueOnce(
      new SocialApiError("Group membership is required.", 403, "forbidden"),
    );
    await user.click(within(cards[1]).getByRole("button", { name: "Post actions" }));
    await user.click(within(cards[1]).getByRole("menuitem", { name: "Edit" }));
    await user.click(within(cards[1]).getByRole("button", { name: "Save changes" }));
    expect(await within(cards[1]).findByRole("alert")).toHaveTextContent(
      "Group membership is required.",
    );

    vi.mocked(socialApi.listMyPosts).mockResolvedValueOnce({
      items: [post1],
      next_cursor: null,
    });
    act(() => {
      realtime.emit({
        v: 1,
        event_id: "e-group-del",
        resource: "group",
        action: "deleted",
        id: "g1",
      });
    });

    await waitFor(() =>
      expect(screen.queryByText(groupPost.body)).not.toBeInTheDocument(),
    );
    expect(socialApi.listMyPosts).toHaveBeenCalledTimes(2);
  });

  it("reacts to a post on a feed card and creates a post with sequential image uploads and partial failure recovery", async () => {
    const createObjectUrl = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValue("blob:preview");
    const revokeObjectUrl = vi
      .spyOn(URL, "revokeObjectURL")
      .mockImplementation(() => {});

    const img1: PostImage = {
      id: "img-1",
      urls: {
        thumb: "/media/posts/p-new/img-1-thumb.webp",
        medium: "/media/posts/p-new/img-1-medium.webp",
        large: "/media/posts/p-new/img-1-large.webp",
      },
      width: 800,
      height: 600,
      display_order: 0,
    };
    const img2: PostImage = {
      id: "img-2",
      urls: {
        thumb: "/media/posts/p-new/img-2-thumb.webp",
        medium: "/media/posts/p-new/img-2-medium.webp",
        large: "/media/posts/p-new/img-2-large.webp",
      },
      width: 800,
      height: 600,
      display_order: 1,
    };

    const callOrder: string[] = [];
    vi.mocked(socialApi.createPost).mockImplementation(async () => {
      callOrder.push("createPost");
      return {
        id: "p-new",
        group_id: null,
        author: { id: "u1", name: "Alice Tenant" },
        title: "Park photos",
        body: "Sunny afternoon walk.",
        comment_count: 0,
        reactions: {},
        my_reaction: null,
        images: [],
        created_at: "2026-12-01T10:00:00Z",
        updated_at: "2026-12-01T10:00:00Z",
      };
    });
    vi.mocked(socialApi.uploadPostImage)
      .mockImplementationOnce(async () => {
        callOrder.push("upload1");
        return img1;
      })
      .mockImplementationOnce(async () => {
        callOrder.push("upload2-fail");
        throw new SocialApiError("Too large", 413, "image_too_large");
      })
      .mockImplementationOnce(async () => {
        callOrder.push("upload2-retry");
        return img2;
      });

    try {
      const user = userEvent.setup();
      const { session } = renderFeed();
      await screen.findByText(post1.body);

      // React to first card
      const firstCard = screen.getAllByRole("article")[0];
      await user.click(
        within(firstCard).getByRole("button", { name: "Add reaction" }),
      );
      await user.click(screen.getByRole("menuitemradio", { name: "Love" }));
      await waitFor(() =>
        expect(socialApi.setPostReaction).toHaveBeenCalledWith(
          session,
          "p1",
          "love",
        ),
      );
      expect(
        within(firstCard).getByRole("button", {
          name: "Love: 1 reaction, selected",
        }),
      ).toHaveAttribute("aria-pressed", "true");

      // Compose with 2 images via composer modal, 2nd fails then succeeds on retry
      await user.click(screen.getByRole("button", { name: "Start a post…" }));
      const composerDialog = screen.getByRole("dialog", { name: "Create a post" });
      await user.type(within(composerDialog).getByLabelText("Post body"), "Sunny afternoon walk.");
      const fileInput = within(composerDialog).getByLabelText(/photos/i) as HTMLInputElement;
      const f1 = new File(["1"], "one.jpg", { type: "image/jpeg" });
      const f2 = new File(["2"], "two.png", { type: "image/png" });
      await user.upload(fileInput, [f1, f2]);
      await user.click(within(composerDialog).getByRole("button", { name: "Publish post" }));

      expect(
        await within(composerDialog).findByText(/Post published; 1 photo failed to upload\./i),
      ).toBeInTheDocument();
      expect(screen.getByText("Sunny afternoon walk.")).toBeInTheDocument();
      expect(within(composerDialog).getByRole("link", { name: "Edit post" })).toHaveAttribute(
        "href",
        "/community/posts/p-new",
      );
      expect(callOrder).toEqual(["createPost", "upload1", "upload2-fail"]);

      // Retry the failed upload
      await user.click(within(composerDialog).getByRole("button", { name: "Retry" }));
      await waitFor(() =>
        expect(screen.getByText("All photos uploaded.")).toBeInTheDocument(),
      );
      expect(callOrder).toEqual([
        "createPost",
        "upload1",
        "upload2-fail",
        "upload2-retry",
      ]);
    } finally {
      createObjectUrl.mockRestore();
      revokeObjectUrl.mockRestore();
    }
  });

  it("preserves newly selected photos when publishing a second post after a prior upload failure", async () => {
    const createObjectUrl = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValue("blob:preview");
    const revokeObjectUrl = vi
      .spyOn(URL, "revokeObjectURL")
      .mockImplementation(() => {});

    const imgNext: PostImage = {
      id: "img-next",
      urls: {
        thumb: "/media/posts/p-second/img-next-thumb.webp",
        medium: "/media/posts/p-second/img-next-medium.webp",
        large: "/media/posts/p-second/img-next-large.webp",
      },
      width: 800,
      height: 600,
      display_order: 0,
    };

    vi.mocked(socialApi.createPost)
      .mockResolvedValueOnce({
        id: "p-first",
        group_id: null,
        author: { id: "u1", name: "Alice Tenant" },
        title: null,
        body: "First post with failed photo.",
        comment_count: 0,
        reactions: {},
        my_reaction: null,
        images: [],
        created_at: "2026-12-01T10:00:00Z",
        updated_at: "2026-12-01T10:00:00Z",
      })
      .mockResolvedValueOnce({
        id: "p-second",
        group_id: null,
        author: { id: "u1", name: "Alice Tenant" },
        title: null,
        body: "Second post with fresh photo.",
        comment_count: 0,
        reactions: {},
        my_reaction: null,
        images: [],
        created_at: "2026-12-01T10:05:00Z",
        updated_at: "2026-12-01T10:05:00Z",
      });

    vi.mocked(socialApi.uploadPostImage)
      .mockRejectedValueOnce(new SocialApiError("Too large", 413, "image_too_large"))
      .mockResolvedValueOnce(imgNext);

    try {
      const user = userEvent.setup();
      const { session } = renderFeed();
      await screen.findByText(post1.body);

      await user.click(screen.getByRole("button", { name: "Start a post…" }));
      const composerDialog = screen.getByRole("dialog", { name: "Create a post" });
      const fileInput = within(composerDialog).getByLabelText(/photos/i) as HTMLInputElement;
      const failFile = new File(["fail"], "fail.jpg", { type: "image/jpeg" });
      await user.type(
        within(composerDialog).getByLabelText("Post body"),
        "First post with failed photo.",
      );
      await user.upload(fileInput, failFile);
      await user.click(within(composerDialog).getByRole("button", { name: "Publish post" }));

      expect(
        await within(composerDialog).findByText(/Post published; 1 photo failed to upload\./i),
      ).toBeInTheDocument();

      const freshFile = new File(["fresh"], "fresh.png", { type: "image/png" });
      await user.upload(fileInput, freshFile);
      await user.type(
        within(composerDialog).getByLabelText("Post body"),
        "Second post with fresh photo.",
      );
      await user.click(within(composerDialog).getByRole("button", { name: "Publish post" }));

      await waitFor(() =>
        expect(socialApi.uploadPostImage).toHaveBeenLastCalledWith(
          session,
          "p-second",
          freshFile,
        ),
      );
      expect(await screen.findByText("Post published.")).toBeInTheDocument();
    } finally {
      createObjectUrl.mockRestore();
      revokeObjectUrl.mockRestore();
    }
  });

  it("renders preview_comments when provided, posts inline comments, and shows optional joined groups rail only when non-empty", async () => {
    vi.mocked(socialApi.listMyGroups).mockResolvedValueOnce({
      items: [
        {
          id: "g-rail",
          created_by: "u1",
          name: "Tampere Housing",
          description: "Local flats",
          created_at: "2026-01-01T00:00:00Z",
          updated_at: "2026-01-01T00:00:00Z",
          member_count: 8,
          my_role: "member",
        },
      ],
      page: 1,
      page_size: 6,
      total: 1,
    });
    vi.mocked(socialApi.listGeneralPosts).mockResolvedValueOnce({
      items: [
        {
          ...post1,
          comment_count: 3,
          preview_comments: [
            {
              id: "c-prev-1",
              post_id: "p1",
              author: { id: "u2", name: "Bob Neighbor" },
              body: "Kaleva is quiet and close to the tram.",
              reactions: { like: 1 },
              my_reaction: null,
              created_at: "2026-11-30T10:15:00Z",
              updated_at: "2026-11-30T10:15:00Z",
            },
          ],
        },
        post2,
      ],
      next_cursor: null,
    });

    const user = userEvent.setup();
    const { session } = renderFeed();

    expect(
      await screen.findByText("Kaleva is quiet and close to the tram."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("complementary", { name: "Groups you joined" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Tampere Housing/i })).toHaveAttribute(
      "href",
      "/community/groups/g-rail",
    );

    // Inline comment on first card updates immediately
    const firstCard = screen.getAllByRole("article")[0];
    await user.type(
      within(firstCard).getByLabelText("Write a comment"),
      "Count me in!",
    );
    await user.click(within(firstCard).getByRole("button", { name: "Post" }));

    await waitFor(() =>
      expect(socialApi.createComment).toHaveBeenCalledWith(
        session,
        "p1",
        "Count me in!",
      ),
    );
    expect(await within(firstCard).findByText("Count me in!")).toBeInTheDocument();
  });
});
