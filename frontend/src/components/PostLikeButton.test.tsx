import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AuthSession } from "../lib/auth";
import { SocialApiError, type SocialPost } from "../lib/social";
import { likePost, unlikePost } from "../services/socialService";
import PostLikeButton from "./PostLikeButton";

vi.mock("../services/socialService", () => ({
  likePost: vi.fn(),
  unlikePost: vi.fn(),
}));

const session: AuthSession = {
  user: {
    id: "user-1",
    name: "Test User",
    email: "test@example.com",
    created_at: "2026-01-01T00:00:00Z",
  },
  access_token: "token-123",
  token_type: "Bearer",
  expires_at: "2026-02-01T00:00:00Z",
};

function makePost(overrides: Partial<SocialPost> = {}): SocialPost {
  return {
    id: "post-1",
    group_id: null,
    author: { id: "author-1", name: "Alex" },
    title: "Hello",
    body: "Post body",
    comment_count: 2,
    like_count: 3,
    liked_by_me: false,
    images: [],
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("PostLikeButton", () => {
  afterEach(() => {
    vi.mocked(likePost).mockReset();
    vi.mocked(unlikePost).mockReset();
  });

  it("renders initial state, aria-pressed, and accessible label with count", () => {
    const { rerender } = render(
      <PostLikeButton session={session} post={makePost({ like_count: 3, liked_by_me: false })} />,
    );

    const unlikedBtn = screen.getByRole("button", {
      name: "Like post (3 likes)",
    });
    expect(unlikedBtn).toHaveAttribute("aria-pressed", "false");
    expect(unlikedBtn).toHaveClass("post-like-btn");
    expect(unlikedBtn).not.toHaveClass("post-like-btn--liked");
    expect(unlikedBtn.querySelector("svg")).toHaveAttribute(
      "aria-hidden",
      "true",
    );

    rerender(
      <PostLikeButton session={session} post={makePost({ like_count: 1, liked_by_me: true })} />,
    );

    const likedBtn = screen.getByRole("button", {
      name: "Unlike post (1 like)",
    });
    expect(likedBtn).toHaveAttribute("aria-pressed", "true");
    expect(likedBtn).toHaveClass("post-like-btn", "post-like-btn--liked");
  });

  it("optimistically increments on like, replaces state with PUT response, and calls onPostChange", async () => {
    const user = userEvent.setup();
    const pending = deferred<SocialPost>();
    vi.mocked(likePost).mockReturnValueOnce(pending.promise);
    const onPostChange = vi.fn();
    const post = makePost({ like_count: 3, liked_by_me: false });

    render(
      <PostLikeButton
        session={session}
        post={post}
        onPostChange={onPostChange}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Like post (3 likes)" }));

    // Optimistic state updates immediately while PUT is pending.
    const optimisticBtn = screen.getByRole("button", {
      name: "Unlike post (4 likes)",
    });
    expect(optimisticBtn).toHaveAttribute("aria-pressed", "true");
    expect(likePost).toHaveBeenCalledTimes(1);
    expect(likePost).toHaveBeenCalledWith(session, "post-1");
    expect(onPostChange).not.toHaveBeenCalled();

    // Server returns updated post (including another user's concurrent like).
    const serverPost = makePost({ like_count: 5, liked_by_me: true });
    pending.resolve(serverPost);

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: "Unlike post (5 likes)" }),
      ).toHaveAttribute("aria-pressed", "true");
    });
    expect(onPostChange).toHaveBeenCalledTimes(1);
    expect(onPostChange).toHaveBeenCalledWith(serverPost);
  });

  it("optimistically decrements on unlike (DELETE 204) and calls onPostChange", async () => {
    const user = userEvent.setup();
    const pending = deferred<void>();
    vi.mocked(unlikePost).mockReturnValueOnce(pending.promise);
    const onPostChange = vi.fn();
    const post = makePost({ like_count: 4, liked_by_me: true });

    render(
      <PostLikeButton
        session={session}
        post={post}
        onPostChange={onPostChange}
      />,
    );

    await user.click(
      screen.getByRole("button", { name: "Unlike post (4 likes)" }),
    );

    expect(
      screen.getByRole("button", { name: "Like post (3 likes)" }),
    ).toHaveAttribute("aria-pressed", "false");
    expect(unlikePost).toHaveBeenCalledTimes(1);
    expect(unlikePost).toHaveBeenCalledWith(session, "post-1");

    pending.resolve(undefined);

    await waitFor(() => {
      expect(onPostChange).toHaveBeenCalledTimes(1);
    });
    expect(onPostChange).toHaveBeenCalledWith({
      ...post,
      liked_by_me: false,
      like_count: 3,
    });
    expect(
      screen.getByRole("button", { name: "Like post (3 likes)" }),
    ).toHaveAttribute("aria-pressed", "false");
  });

  it("reverts state and shows an inline role=alert error on 403 failure", async () => {
    const user = userEvent.setup();
    vi.mocked(likePost).mockRejectedValueOnce(
      new SocialApiError("Forbidden", 403, "forbidden"),
    );
    const onPostChange = vi.fn();
    const post = makePost({ group_id: "group-1", like_count: 2, liked_by_me: false });

    render(
      <PostLikeButton
        session={session}
        post={post}
        onPostChange={onPostChange}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Like post (2 likes)" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Join this group to like this post.");
    expect(
      screen.getByRole("button", { name: "Like post (2 likes)" }),
    ).toHaveAttribute("aria-pressed", "false");
    expect(onPostChange).not.toHaveBeenCalled();
  });

  it("serializes rapid double click: sends only 1 request while in flight and matches last click", async () => {
    const user = userEvent.setup();
    const likeDeferred = deferred<SocialPost>();
    const unlikeDeferred = deferred<void>();
    vi.mocked(likePost).mockReturnValueOnce(likeDeferred.promise);
    vi.mocked(unlikePost).mockReturnValueOnce(unlikeDeferred.promise);
    const onPostChange = vi.fn();
    const post = makePost({ like_count: 3, liked_by_me: false });

    render(
      <PostLikeButton
        session={session}
        post={post}
        onPostChange={onPostChange}
      />,
    );

    // Click 1 -> like
    await user.click(screen.getByRole("button", { name: "Like post (3 likes)" }));
    expect(
      screen.getByRole("button", { name: "Unlike post (4 likes)" }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(likePost).toHaveBeenCalledTimes(1);
    expect(unlikePost).not.toHaveBeenCalled();

    // Click 2 while PUT is still in flight -> desired becomes false, no second request yet
    await user.click(
      screen.getByRole("button", { name: "Unlike post (4 likes)" }),
    );
    expect(
      screen.getByRole("button", { name: "Like post (3 likes)" }),
    ).toHaveAttribute("aria-pressed", "false");
    expect(likePost).toHaveBeenCalledTimes(1);
    expect(unlikePost).not.toHaveBeenCalled();

    // Resolve first PUT -> should immediately flush DELETE
    likeDeferred.resolve(makePost({ like_count: 4, liked_by_me: true }));

    await waitFor(() => {
      expect(unlikePost).toHaveBeenCalledTimes(1);
    });
    expect(unlikePost).toHaveBeenCalledWith(session, "post-1");

    // Resolve DELETE -> settles at unliked, count 3
    unlikeDeferred.resolve(undefined);

    await waitFor(() => {
      expect(onPostChange).toHaveBeenCalledTimes(1);
    });
    expect(onPostChange).toHaveBeenCalledWith(
      expect.objectContaining({ liked_by_me: false, like_count: 3 }),
    );
    expect(
      screen.getByRole("button", { name: "Like post (3 likes)" }),
    ).toHaveAttribute("aria-pressed", "false");
  });

  it("sends only 1 request total on rapid triple click", async () => {
    const user = userEvent.setup();
    const likeDeferred = deferred<SocialPost>();
    vi.mocked(likePost).mockReturnValueOnce(likeDeferred.promise);
    const onPostChange = vi.fn();
    const post = makePost({ like_count: 3, liked_by_me: false });

    render(
      <PostLikeButton
        session={session}
        post={post}
        onPostChange={onPostChange}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Like post (3 likes)" }));
    await user.click(
      screen.getByRole("button", { name: "Unlike post (4 likes)" }),
    );
    await user.click(screen.getByRole("button", { name: "Like post (3 likes)" }));

    expect(likePost).toHaveBeenCalledTimes(1);
    expect(unlikePost).not.toHaveBeenCalled();

    const serverPost = makePost({ like_count: 4, liked_by_me: true });
    likeDeferred.resolve(serverPost);

    await waitFor(() => {
      expect(onPostChange).toHaveBeenCalledTimes(1);
    });
    expect(likePost).toHaveBeenCalledTimes(1);
    expect(unlikePost).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: "Unlike post (4 likes)" }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(onPostChange).toHaveBeenCalledWith(serverPost);
  });

  it("syncs from updated props when idle and resets when post id changes", () => {
    const { rerender } = render(
      <PostLikeButton
        session={session}
        post={makePost({ id: "post-1", like_count: 3, liked_by_me: false })}
      />,
    );

    expect(
      screen.getByRole("button", { name: "Like post (3 likes)" }),
    ).toHaveAttribute("aria-pressed", "false");

    // Realtime refetch updates counts and liked_by_me while idle
    rerender(
      <PostLikeButton
        session={session}
        post={makePost({ id: "post-1", like_count: 9, liked_by_me: true })}
      />,
    );

    expect(
      screen.getByRole("button", { name: "Unlike post (9 likes)" }),
    ).toHaveAttribute("aria-pressed", "true");

    // Post ID changes
    rerender(
      <PostLikeButton
        session={session}
        post={makePost({ id: "post-2", like_count: 0, liked_by_me: false })}
      />,
    );

    expect(
      screen.getByRole("button", { name: "Like post (0 likes)" }),
    ).toHaveAttribute("aria-pressed", "false");
  });

  it("does not throw or invoke callbacks when unmounted while in flight", async () => {
    const user = userEvent.setup();
    const pending = deferred<SocialPost>();
    vi.mocked(likePost).mockReturnValueOnce(pending.promise);
    const onPostChange = vi.fn();

    const { unmount } = render(
      <PostLikeButton
        session={session}
        post={makePost({ like_count: 1, liked_by_me: false })}
        onPostChange={onPostChange}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Like post (1 like)" }));
    unmount();

    pending.resolve(makePost({ like_count: 2, liked_by_me: true }));
    await Promise.resolve();

    expect(onPostChange).not.toHaveBeenCalled();
  });
});
