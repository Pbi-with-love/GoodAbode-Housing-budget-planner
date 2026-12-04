import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AuthSession } from "../lib/auth";
import { SocialApiError, type SocialComment } from "../lib/social";
import {
  removeCommentReaction,
  setCommentReaction,
} from "../services/socialService";
import CommentReactions from "./CommentReactions";

vi.mock("../services/socialService", () => ({
  setCommentReaction: vi.fn(),
  removeCommentReaction: vi.fn(),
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

function makeComment(overrides: Partial<SocialComment> = {}): SocialComment {
  return {
    id: "comment-1",
    post_id: "post-1",
    author: { id: "author-1", name: "Sam" },
    body: "Nice post!",
    reactions: {},
    my_reaction: null,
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

describe("CommentReactions", () => {
  afterEach(() => {
    vi.mocked(setCommentReaction).mockReset();
    vi.mocked(removeCommentReaction).mockReset();
  });

  it("renders per-reaction counts sorted by count desc (tie-broken by REACTION_KEYS order) and active state", () => {
    render(
      <CommentReactions
        session={session}
        comment={makeComment({
          reactions: { sad: 1, love: 3, haha: 1, like: 3 },
          my_reaction: "love",
        })}
      />,
    );

    const pills = screen
      .getAllByRole("button")
      .filter((btn) => btn.hasAttribute("aria-pressed"));
    expect(pills).toHaveLength(4);
    expect(pills.map((btn) => btn.getAttribute("aria-label"))).toEqual([
      "Like: 3 reactions",
      "Love: 3 reactions, selected",
      "Haha: 1 reaction",
      "Sad: 1 reaction",
    ]);

    expect(pills[0]).toHaveAttribute("aria-pressed", "false");
    expect(pills[1]).toHaveAttribute("aria-pressed", "true");
    expect(pills[1]).toHaveClass("comment-reactions__pill--active");
  });

  it("opens picker with exact 5 options and sets, changes, and removes reactions", async () => {
    const user = userEvent.setup();
    const onCommentChange = vi.fn();

    const afterLove = makeComment({
      reactions: { love: 1 },
      my_reaction: "love",
    });
    const afterHaha = makeComment({
      reactions: { haha: 1 },
      my_reaction: "haha",
    });

    vi.mocked(setCommentReaction)
      .mockResolvedValueOnce(afterLove)
      .mockResolvedValueOnce(afterHaha);
    vi.mocked(removeCommentReaction).mockResolvedValueOnce(undefined);

    render(
      <CommentReactions
        session={session}
        comment={makeComment()}
        onCommentChange={onCommentChange}
      />,
    );

    const trigger = screen.getByRole("button", { name: "React" });
    expect(trigger).toHaveAttribute("aria-haspopup", "menu");
    expect(trigger).toHaveAttribute("aria-expanded", "false");

    // Open menu and check exact 5 options in order
    await user.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");

    const menu = screen.getByRole("menu", { name: "Choose a reaction" });
    expect(menu).toBeInTheDocument();

    const items = screen.getAllByRole("menuitemradio");
    expect(items).toHaveLength(5);
    expect(items.map((item) => item.getAttribute("aria-label"))).toEqual([
      "Like",
      "Love",
      "Haha",
      "Wow",
      "Sad",
    ]);
    items.forEach((item) => {
      expect(item).toHaveAttribute("aria-checked", "false");
    });

    // Set "Love" (PUT)
    await user.click(screen.getByRole("menuitemradio", { name: "Love" }));
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();

    await waitFor(() => {
      expect(onCommentChange).toHaveBeenCalledWith(afterLove);
    });
    expect(setCommentReaction).toHaveBeenNthCalledWith(
      1,
      session,
      "comment-1",
      "love",
    );
    expect(
      screen.getByRole("button", { name: "Love: 1 reaction, selected" }),
    ).toHaveAttribute("aria-pressed", "true");

    // Change to "Haha" (PUT)
    await user.click(trigger);
    expect(
      screen.getByRole("menuitemradio", { name: "Love" }),
    ).toHaveAttribute("aria-checked", "true");
    await user.click(screen.getByRole("menuitemradio", { name: "Haha" }));

    await waitFor(() => {
      expect(onCommentChange).toHaveBeenCalledWith(afterHaha);
    });
    expect(setCommentReaction).toHaveBeenNthCalledWith(
      2,
      session,
      "comment-1",
      "haha",
    );
    expect(
      screen.getByRole("button", { name: "Haha: 1 reaction, selected" }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(
      screen.queryByRole("button", { name: /Love:/ }),
    ).not.toBeInTheDocument();

    // Remove by choosing current reaction "Haha" again (DELETE 204)
    await user.click(trigger);
    await user.click(screen.getByRole("menuitemradio", { name: "Haha" }));

    await waitFor(() => {
      expect(removeCommentReaction).toHaveBeenCalledWith(session, "comment-1");
    });
    await waitFor(() => {
      expect(onCommentChange).toHaveBeenCalledTimes(3);
    });
    expect(onCommentChange).toHaveBeenLastCalledWith({
      ...afterHaha,
      reactions: {},
      my_reaction: null,
    });
    expect(
      screen.queryByRole("button", { name: /Haha:/ }),
    ).not.toBeInTheDocument();
  });

  it("toggles reactions when clicking summary pills directly", async () => {
    const user = userEvent.setup();
    vi.mocked(removeCommentReaction).mockResolvedValueOnce(undefined);
    const onCommentChange = vi.fn();

    render(
      <CommentReactions
        session={session}
        comment={makeComment({
          reactions: { like: 2 },
          my_reaction: "like",
        })}
        onCommentChange={onCommentChange}
      />,
    );

    await user.click(
      screen.getByRole("button", { name: "Like: 2 reactions, selected" }),
    );

    expect(
      screen.getByRole("button", { name: "Like: 1 reaction" }),
    ).toHaveAttribute("aria-pressed", "false");

    await waitFor(() => {
      expect(removeCommentReaction).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      expect(onCommentChange).toHaveBeenCalledWith(
        expect.objectContaining({
          reactions: { like: 1 },
          my_reaction: null,
        }),
      );
    });
  });

  it("supports keyboard navigation (ArrowRight, ArrowLeft, Home, End, Enter, Space, Escape) and outside click", async () => {
    const user = userEvent.setup();
    const afterWow = makeComment({
      reactions: { wow: 1 },
      my_reaction: "wow",
    });
    const afterLike = makeComment({
      reactions: { like: 1 },
      my_reaction: "like",
    });
    vi.mocked(setCommentReaction)
      .mockResolvedValueOnce(afterWow)
      .mockResolvedValueOnce(afterLike);

    render(
      <div>
        <button type="button">Outside</button>
        <CommentReactions session={session} comment={makeComment()} />
      </div>,
    );

    const trigger = screen.getByRole("button", { name: "React" });
    await user.click(trigger);

    // Initially focuses first option ("Like") when no reaction is set
    expect(screen.getByRole("menuitemradio", { name: "Like" })).toHaveFocus();

    // ArrowRight moves forward
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("menuitemradio", { name: "Love" })).toHaveFocus();

    // End jumps to last ("Sad")
    await user.keyboard("{End}");
    expect(screen.getByRole("menuitemradio", { name: "Sad" })).toHaveFocus();

    // ArrowRight wraps to first ("Like")
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("menuitemradio", { name: "Like" })).toHaveFocus();

    // ArrowLeft wraps to last ("Sad")
    await user.keyboard("{ArrowLeft}");
    expect(screen.getByRole("menuitemradio", { name: "Sad" })).toHaveFocus();

    // ArrowLeft moves to "Wow"
    await user.keyboard("{ArrowLeft}");
    expect(screen.getByRole("menuitemradio", { name: "Wow" })).toHaveFocus();

    // Enter selects "Wow", closes menu, and returns focus to trigger
    await user.keyboard("{Enter}");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();

    await waitFor(() => {
      expect(setCommentReaction).toHaveBeenNthCalledWith(
        1,
        session,
        "comment-1",
        "wow",
      );
    });

    // Re-opening focuses current reaction ("Wow")
    await user.click(trigger);
    expect(screen.getByRole("menuitemradio", { name: "Wow" })).toHaveFocus();

    // Home jumps to first ("Like") and Space selects it
    await user.keyboard("{Home}");
    expect(screen.getByRole("menuitemradio", { name: "Like" })).toHaveFocus();
    await user.keyboard(" ");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();

    await waitFor(() => {
      expect(setCommentReaction).toHaveBeenNthCalledWith(
        2,
        session,
        "comment-1",
        "like",
      );
    });

    // Escape closes menu and returns focus to trigger
    await user.click(trigger);
    expect(screen.getByRole("menu")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();

    // Clicking outside closes menu
    await user.click(trigger);
    expect(screen.getByRole("menu")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Outside" }));
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("reverts optimistic state and shows role=alert on 403 error", async () => {
    const user = userEvent.setup();
    vi.mocked(setCommentReaction).mockRejectedValueOnce(
      new SocialApiError("Forbidden", 403, "forbidden"),
    );
    const onCommentChange = vi.fn();

    render(
      <CommentReactions
        session={session}
        comment={makeComment({
          reactions: { like: 1 },
          my_reaction: null,
        })}
        onCommentChange={onCommentChange}
      />,
    );

    await user.click(screen.getByRole("button", { name: "React" }));
    await user.click(screen.getByRole("menuitemradio", { name: "Love" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Join this group to react to comments.");
    expect(
      screen.queryByRole("button", { name: /Love:/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Like: 1 reaction" }),
    ).toHaveAttribute("aria-pressed", "false");
    expect(onCommentChange).not.toHaveBeenCalled();
  });

  it("serializes rapid reaction changes (1 request in flight at a time, final state matches last choice)", async () => {
    const user = userEvent.setup();
    const firstPut = deferred<SocialComment>();
    const secondPut = deferred<SocialComment>();
    vi.mocked(setCommentReaction)
      .mockReturnValueOnce(firstPut.promise)
      .mockReturnValueOnce(secondPut.promise);
    const onCommentChange = vi.fn();

    render(
      <CommentReactions
        session={session}
        comment={makeComment({ reactions: { like: 1 }, my_reaction: null })}
        onCommentChange={onCommentChange}
      />,
    );

    const trigger = screen.getByRole("button", { name: "React" });

    // Pick "Like" -> starts PUT #1
    await user.click(trigger);
    await user.click(screen.getByRole("menuitemradio", { name: "Like" }));
    expect(setCommentReaction).toHaveBeenCalledTimes(1);
    expect(setCommentReaction).toHaveBeenCalledWith(session, "comment-1", "like");
    expect(
      screen.getByRole("button", { name: "Like: 2 reactions, selected" }),
    ).toBeInTheDocument();

    // While PUT #1 is in flight, switch to "Love", then switch to "Haha"
    await user.click(trigger);
    await user.click(screen.getByRole("menuitemradio", { name: "Love" }));
    await user.click(trigger);
    await user.click(screen.getByRole("menuitemradio", { name: "Haha" }));

    // Still only 1 request in flight; optimistic UI reflects "Haha"
    expect(setCommentReaction).toHaveBeenCalledTimes(1);
    expect(
      screen.getByRole("button", { name: "Haha: 1 reaction, selected" }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(
      screen.getByRole("button", { name: "Like: 1 reaction" }),
    ).toHaveAttribute("aria-pressed", "false");

    // Resolve PUT #1 -> skips "Love" and sends PUT #2 for "Haha"
    firstPut.resolve(
      makeComment({ reactions: { like: 2 }, my_reaction: "like" }),
    );

    await waitFor(() => {
      expect(setCommentReaction).toHaveBeenCalledTimes(2);
    });
    expect(setCommentReaction).toHaveBeenNthCalledWith(
      2,
      session,
      "comment-1",
      "haha",
    );

    const finalComment = makeComment({
      reactions: { like: 1, haha: 1 },
      my_reaction: "haha",
    });
    secondPut.resolve(finalComment);

    await waitFor(() => {
      expect(onCommentChange).toHaveBeenCalledTimes(1);
    });
    expect(onCommentChange).toHaveBeenCalledWith(finalComment);
    expect(
      screen.getByRole("button", { name: "Haha: 1 reaction, selected" }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(
      screen.getByRole("button", { name: "Like: 1 reaction" }),
    ).toHaveAttribute("aria-pressed", "false");
  });

  it("syncs from updated props when idle", () => {
    const { rerender } = render(
      <CommentReactions
        session={session}
        comment={makeComment({ reactions: { like: 1 }, my_reaction: null })}
      />,
    );

    expect(
      screen.getByRole("button", { name: "Like: 1 reaction" }),
    ).toBeInTheDocument();

    rerender(
      <CommentReactions
        session={session}
        comment={makeComment({
          reactions: { like: 2, wow: 1 },
          my_reaction: "wow",
        })}
      />,
    );

    expect(
      screen.getByRole("button", { name: "Like: 2 reactions" }),
    ).toHaveAttribute("aria-pressed", "false");
    expect(
      screen.getByRole("button", { name: "Wow: 1 reaction, selected" }),
    ).toHaveAttribute("aria-pressed", "true");
  });
});
