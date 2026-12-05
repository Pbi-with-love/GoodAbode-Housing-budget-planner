import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthSession } from "../lib/auth";
import {
  SocialApiError,
  type ReactionCounts,
  type ReactionKey,
  type SocialComment,
  type SocialPost,
} from "../lib/social";
import * as socialService from "../services/socialService";
import ReactionBar from "./ReactionBar";

vi.mock("../services/socialService", () => ({
  setPostReaction: vi.fn(),
  removePostReaction: vi.fn(),
  setCommentReaction: vi.fn(),
  removeCommentReaction: vi.fn(),
}));

const session: AuthSession = {
  user: {
    id: "u1",
    name: "Alice",
    email: "alice@example.com",
    created_at: "2026-01-01T00:00:00Z",
    role: "tenant",
  },
  access_token: "token-u1",
  token_type: "Bearer",
  expires_at: "2027-01-01T00:00:00Z",
};

function makePost(overrides: Partial<SocialPost> = {}): SocialPost {
  return {
    id: "p1",
    group_id: null,
    author: { id: "u2", name: "Bob" },
    title: "Hello",
    body: "Post body",
    comment_count: 0,
    reactions: {},
    my_reaction: null,
    images: [],
    created_at: "2026-12-01T10:00:00Z",
    updated_at: "2026-12-01T10:00:00Z",
    ...overrides,
  };
}

function makeComment(overrides: Partial<SocialComment> = {}): SocialComment {
  return {
    id: "c1",
    post_id: "p1",
    author: { id: "u2", name: "Bob" },
    body: "Great point!",
    reactions: {},
    my_reaction: null,
    created_at: "2026-12-01T10:00:00Z",
    updated_at: "2026-12-01T10:00:00Z",
    ...overrides,
  };
}

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("ReactionBar", () => {
  it("renders a neutral Add reaction trigger when unreacted and shows user's reaction once reacted", () => {
    const { rerender } = render(
      <ReactionBar
        session={session}
        targetKind="post"
        targetId="p1"
        reactions={{ like: 2, love: 1 }}
        myReaction={null}
      />,
    );

    const addBtn = screen.getByRole("button", { name: "Add reaction" });
    expect(addBtn).toHaveAttribute("aria-haspopup", "menu");
    expect(addBtn).toHaveAttribute("aria-expanded", "false");
    expect(addBtn.querySelector("svg")).toBeInTheDocument();

    expect(
      screen.getByRole("button", { name: "Like: 2 reactions" }),
    ).toHaveAttribute("aria-pressed", "false");
    expect(
      screen.getByRole("button", { name: "Love: 1 reaction" }),
    ).toHaveAttribute("aria-pressed", "false");

    rerender(
      <ReactionBar
        session={session}
        targetKind="post"
        targetId="p1"
        reactions={{ like: 2, love: 1 }}
        myReaction="love"
      />,
    );

    const changeBtn = screen.getByRole("button", {
      name: "Change reaction (Love)",
    });
    expect(changeBtn).toHaveTextContent("Love");
    expect(
      screen.getByRole("button", { name: "Love: 1 reaction, selected" }),
    ).toHaveAttribute("aria-pressed", "true");
  });

  it("sets, replaces, and removes a post reaction using the post endpoints", async () => {
    const user = userEvent.setup();
    const onReactionsChange = vi.fn();

    vi.mocked(socialService.setPostReaction)
      .mockResolvedValueOnce(
        makePost({ reactions: { love: 1 }, my_reaction: "love" }),
      )
      .mockResolvedValueOnce(
        makePost({ reactions: { haha: 1 }, my_reaction: "haha" }),
      );
    vi.mocked(socialService.removePostReaction).mockResolvedValueOnce(undefined);

    render(
      <ReactionBar
        session={session}
        targetKind="post"
        targetId="p1"
        reactions={{}}
        myReaction={null}
        onReactionsChange={onReactionsChange}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Add reaction" }));
    const menu = screen.getByRole("menu", { name: "Choose a reaction" });
    const options = within(menu).getAllByRole("menuitemradio");
    expect(options.map((el) => el.getAttribute("aria-label"))).toEqual([
      "Like",
      "Love",
      "Haha",
      "Wow",
      "Sad",
    ]);

    await user.click(within(menu).getByRole("menuitemradio", { name: "Love" }));
    await waitFor(() =>
      expect(socialService.setPostReaction).toHaveBeenCalledWith(
        session,
        "p1",
        "love",
      ),
    );
    expect(onReactionsChange).toHaveBeenLastCalledWith({
      reactions: { love: 1 },
      my_reaction: "love",
    });

    await user.click(
      screen.getByRole("button", { name: "Change reaction (Love)" }),
    );
    await user.click(screen.getByRole("menuitemradio", { name: "Haha" }));
    await waitFor(() =>
      expect(socialService.setPostReaction).toHaveBeenLastCalledWith(
        session,
        "p1",
        "haha",
      ),
    );
    expect(
      screen.getByRole("button", { name: "Haha: 1 reaction, selected" }),
    ).toBeInTheDocument();

    // Clicking selected pill removes the reaction
    await user.click(
      screen.getByRole("button", { name: "Haha: 1 reaction, selected" }),
    );
    await waitFor(() =>
      expect(socialService.removePostReaction).toHaveBeenCalledWith(
        session,
        "p1",
      ),
    );
    expect(
      screen.getByRole("button", { name: "Add reaction" }),
    ).toBeInTheDocument();
    expect(onReactionsChange).toHaveBeenLastCalledWith({
      reactions: {},
      my_reaction: null,
    });
  });

  it("sets and removes comment reactions using the comment endpoints", async () => {
    const user = userEvent.setup();
    vi.mocked(socialService.setCommentReaction).mockResolvedValueOnce(
      makeComment({ reactions: { wow: 1 }, my_reaction: "wow" }),
    );
    vi.mocked(socialService.removeCommentReaction).mockResolvedValueOnce(
      undefined,
    );

    render(
      <ReactionBar
        session={session}
        targetKind="comment"
        targetId="c1"
        reactions={{}}
        myReaction={null}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Add reaction" }));
    await user.click(screen.getByRole("menuitemradio", { name: "Wow" }));

    await waitFor(() =>
      expect(socialService.setCommentReaction).toHaveBeenCalledWith(
        session,
        "c1",
        "wow",
      ),
    );
    expect(socialService.setPostReaction).not.toHaveBeenCalled();

    await user.click(
      screen.getByRole("button", { name: "Wow: 1 reaction, selected" }),
    );
    await waitFor(() =>
      expect(socialService.removeCommentReaction).toHaveBeenCalledWith(
        session,
        "c1",
      ),
    );
  });

  it("supports keyboard navigation (ArrowRight, ArrowLeft, Home, End, Enter, Escape)", async () => {
    const user = userEvent.setup();
    vi.mocked(socialService.setCommentReaction).mockResolvedValueOnce(
      makeComment({ reactions: { sad: 1 }, my_reaction: "sad" }),
    );

    render(
      <ReactionBar
        session={session}
        targetKind="comment"
        targetId="c1"
        reactions={{}}
        myReaction={null}
      />,
    );

    const trigger = screen.getByRole("button", { name: "Add reaction" });
    await user.click(trigger);

    const likeOption = screen.getByRole("menuitemradio", { name: "Like" });
    const loveOption = screen.getByRole("menuitemradio", { name: "Love" });
    const sadOption = screen.getByRole("menuitemradio", { name: "Sad" });

    expect(likeOption).toHaveFocus();
    await user.keyboard("{ArrowRight}");
    expect(loveOption).toHaveFocus();
    await user.keyboard("{End}");
    expect(sadOption).toHaveFocus();
    await user.keyboard("{Home}");
    expect(likeOption).toHaveFocus();
    await user.keyboard("{ArrowLeft}");
    expect(sadOption).toHaveFocus();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();

    await user.keyboard("{ArrowDown}");
    await user.keyboard("{End}");
    await user.keyboard("{Enter}");
    await waitFor(() =>
      expect(socialService.setCommentReaction).toHaveBeenCalledWith(
        session,
        "c1",
        "sad",
      ),
    );
    expect(
      screen.getByRole("button", { name: "Change reaction (Sad)" }),
    ).toHaveFocus();
  });

  it("reverts optimistic update and shows role=alert on 403 error for posts and comments", async () => {
    const user = userEvent.setup();
    vi.mocked(socialService.setPostReaction).mockRejectedValueOnce(
      new SocialApiError("Group membership is required.", 403, "forbidden"),
    );

    const { unmount } = render(
      <ReactionBar
        session={session}
        targetKind="post"
        targetId="p1"
        reactions={{ like: 1 }}
        myReaction={null}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Like: 1 reaction" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Join this group to react to posts.",
    );
    expect(
      screen.getByRole("button", { name: "Like: 1 reaction" }),
    ).toHaveAttribute("aria-pressed", "false");
    unmount();

    vi.mocked(socialService.setCommentReaction).mockRejectedValueOnce(
      new SocialApiError("Group membership is required.", 403, "forbidden"),
    );
    render(
      <ReactionBar
        session={session}
        targetKind="comment"
        targetId="c1"
        reactions={{}}
        myReaction={null}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Add reaction" }));
    await user.click(screen.getByRole("menuitemradio", { name: "Love" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Join this group to react to comments.",
    );
    expect(
      screen.getByRole("button", { name: "Add reaction" }),
    ).toBeInTheDocument();
  });

  it("serializes rapid post reaction clicks with at most one request in flight and final state matching last click", async () => {
    const user = userEvent.setup();
    const first = deferred<SocialPost>();
    const second = deferred<SocialPost>();

    vi.mocked(socialService.setPostReaction)
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);

    render(
      <ReactionBar
        session={session}
        targetKind="post"
        targetId="p1"
        reactions={{ like: 1 }}
        myReaction={null}
      />,
    );

    // Click Like pill -> starts PUT(like)
    await user.click(screen.getByRole("button", { name: "Like: 1 reaction" }));
    expect(socialService.setPostReaction).toHaveBeenCalledTimes(1);
    expect(
      screen.getByRole("button", { name: "Like: 2 reactions, selected" }),
    ).toBeInTheDocument();

    // While PUT(like) is in flight, open picker and choose Love, then choose Wow
    await user.click(
      screen.getByRole("button", { name: "Change reaction (Like)" }),
    );
    await user.click(screen.getByRole("menuitemradio", { name: "Love" }));
    await user.click(
      screen.getByRole("button", { name: "Change reaction (Love)" }),
    );
    await user.click(screen.getByRole("menuitemradio", { name: "Wow" }));

    // Still only 1 request in flight (Love was coalesced into Wow!)
    expect(socialService.setPostReaction).toHaveBeenCalledTimes(1);
    expect(
      screen.getByRole("button", { name: "Wow: 1 reaction, selected" }),
    ).toBeInTheDocument();

    first.resolve(makePost({ reactions: { like: 2 }, my_reaction: "like" }));
    await waitFor(() =>
      expect(socialService.setPostReaction).toHaveBeenCalledTimes(2),
    );
    expect(socialService.setPostReaction).toHaveBeenNthCalledWith(
      2,
      session,
      "p1",
      "wow",
    );

    second.resolve(
      makePost({ reactions: { like: 1, wow: 1 }, my_reaction: "wow" }),
    );
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Wow: 1 reaction, selected" }),
      ).toBeInTheDocument(),
    );
    expect(
      screen.getByRole("button", { name: "Like: 1 reaction" }),
    ).toBeInTheDocument();
  });

  it("syncs updated props when idle (e.g. realtime refetch)", () => {
    const initial: ReactionCounts = { like: 1 };
    const next: ReactionCounts = { like: 1, love: 3 };
    const { rerender } = render(
      <ReactionBar
        session={session}
        targetKind="post"
        targetId="p1"
        reactions={initial}
        myReaction={null}
      />,
    );

    expect(
      screen.getByRole("button", { name: "Like: 1 reaction" }),
    ).toBeInTheDocument();

    rerender(
      <ReactionBar
        session={session}
        targetKind="post"
        targetId="p1"
        reactions={next}
        myReaction={"love" as ReactionKey}
      />,
    );

    expect(
      screen.getByRole("button", { name: "Love: 3 reactions, selected" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Change reaction (Love)" }),
    ).toBeInTheDocument();
  });
});
