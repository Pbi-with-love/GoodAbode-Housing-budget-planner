import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthSession, AuthUser } from "../lib/auth";
import {
  SocialApiError,
  type SocialComment,
  type SocialPost,
} from "../lib/social";
import * as socialService from "../services/socialService";
import CommunityPostCard, {
  type CommunityPostCardProps,
} from "./CommunityPostCard";

vi.mock("../services/socialService", () => ({
  updatePost: vi.fn(),
  listPostComments: vi.fn(),
  createComment: vi.fn(),
  setPostReaction: vi.fn(),
  removePostReaction: vi.fn(),
  setCommentReaction: vi.fn(),
  removeCommentReaction: vi.fn(),
  uploadPostImage: vi.fn(),
  deletePostImage: vi.fn(),
  reorderPostImages: vi.fn(),
}));

const aliceUser: AuthUser = {
  id: "u1",
  name: "Alice Example",
  email: "alice@example.com",
  created_at: "2026-01-01T00:00:00Z",
  role: "tenant",
};

const bobUser: AuthUser = {
  id: "u2",
  name: "Bob Neighbor",
  email: "bob@example.com",
  created_at: "2026-01-01T00:00:00Z",
  role: "tenant",
};

const adminUser: AuthUser = {
  id: "u-admin",
  name: "Admin Mod",
  email: "admin@example.com",
  created_at: "2026-01-01T00:00:00Z",
  role: "admin",
};

const session: AuthSession = {
  user: aliceUser,
  access_token: "token-u1",
  token_type: "Bearer",
  expires_at: "2027-01-01T00:00:00Z",
};

function makeComment(overrides: Partial<SocialComment> = {}): SocialComment {
  return {
    id: "c1",
    post_id: "p1",
    author: { id: "u2", name: "Bob Neighbor" },
    body: "First comment",
    reactions: {},
    my_reaction: null,
    created_at: "2026-12-01T10:05:00Z",
    updated_at: "2026-12-01T10:05:00Z",
    ...overrides,
  };
}

function makePost(overrides: Partial<SocialPost> = {}): SocialPost {
  return {
    id: "p1",
    group_id: null,
    author: { id: "u1", name: "Alice Example" },
    title: "Best coffee near Hervanta",
    body: "Looking for quiet cafes with good wifi.",
    comment_count: 0,
    reactions: {},
    my_reaction: null,
    images: [],
    created_at: "2026-12-01T10:00:00Z",
    updated_at: "2026-12-01T10:00:00Z",
    ...overrides,
  };
}

function renderCard(overrides: Partial<CommunityPostCardProps> = {}) {
  const props: CommunityPostCardProps = {
    session,
    user: aliceUser,
    post: makePost(),
    loginFrom: "/community",
    onPostUpdated: vi.fn(),
    onPostReactionsChange: vi.fn(),
    onPostImagesChange: vi.fn(),
    onRequestDeletePost: vi.fn(),
    onCommentCreated: vi.fn(),
    onStatusNotice: vi.fn(),
    ...overrides,
  };

  const result = render(
    <MemoryRouter>
      <CommunityPostCard {...props} />
    </MemoryRouter>,
  );

  return { ...result, props };
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("CommunityPostCard", () => {
  it("renders preview_comments in reading order with reaction counts and supports omitted preview_comments", () => {
    const c1 = makeComment({
      id: "c1",
      author: { id: "u2", name: "Bob Neighbor" },
      body: "Try the campus library cafe.",
      reactions: { like: 2, love: 1 },
      created_at: "2026-12-01T10:05:00Z",
    });
    const c2 = makeComment({
      id: "c2",
      author: { id: "u3", name: "Carol Student" },
      body: "Duo mall also has a quiet corner.",
      reactions: {},
      created_at: "2026-12-01T10:10:00Z",
    });

    const { unmount } = renderCard({
      post: makePost({
        comment_count: 4,
        preview_comments: [c1, c2],
        updated_at: "2026-12-01T10:30:00Z",
      }),
      posInSet: 2,
      setSize: 10,
      showOriginBadge: true,
      titleHeadingLevel: "h3",
    });

    const article = screen.getByRole("article");
    expect(article).toHaveAttribute("aria-posinset", "2");
    expect(article).toHaveAttribute("aria-setsize", "10");
    expect(article).toHaveAttribute("tabindex", "-1");
    expect(screen.getByText("(edited)")).toBeInTheDocument();
    expect(screen.getByText("General feed")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 3, name: "Best coffee near Hervanta" }),
    ).toBeInTheDocument();

    const listItems = screen.getAllByRole("listitem");
    expect(listItems).toHaveLength(2);
    expect(listItems[0]).toHaveTextContent("Bob Neighbor");
    expect(listItems[0]).toHaveTextContent("Try the campus library cafe.");
    expect(listItems[0]).toHaveTextContent("3 reactions");
    expect(listItems[1]).toHaveTextContent("Carol Student");
    expect(listItems[1]).toHaveTextContent("Duo mall also has a quiet corner.");

    expect(
      screen.getByRole("button", { name: "View 2 more comments" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "4 comments" }),
    ).toHaveAttribute("href", "/community/posts/p1");

    unmount();

    // When preview_comments is omitted/undefined
    const postWithoutPreviews = makePost({
      group_id: "g1",
      comment_count: 3,
    });
    delete postWithoutPreviews.preview_comments;

    renderCard({
      post: postWithoutPreviews,
      showOriginBadge: true,
    });

    expect(screen.queryByRole("listitem")).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "View 3 comments" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View group" })).toHaveAttribute(
      "href",
      "/community/groups/g1",
    );
  });

  it("expands comments in place via listPostComments, supports pagination with View all, and handles retry on error", async () => {
    const user = userEvent.setup();
    const c1 = makeComment({ id: "c1", body: "Comment one" });
    const c2 = makeComment({ id: "c2", body: "Comment two" });
    const c3 = makeComment({ id: "c3", body: "Comment three" });
    const c4 = makeComment({ id: "c4", body: "Comment four" });

    vi.mocked(socialService.listPostComments)
      .mockRejectedValueOnce(new SocialApiError("Temporary failure", 500))
      .mockResolvedValueOnce({
        items: [c1, c2, c3],
        next_cursor: "cursor-3",
      })
      .mockResolvedValueOnce({
        items: [c4],
        next_cursor: null,
      });

    renderCard({
      post: makePost({
        comment_count: 4,
        preview_comments: [c1, c2],
      }),
    });

    await user.click(
      screen.getByRole("button", { name: "View 2 more comments" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Temporary failure",
    );

    await user.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() =>
      expect(socialService.listPostComments).toHaveBeenNthCalledWith(
        2,
        session,
        "p1",
        { after: undefined, limit: 10 },
      ),
    );

    expect(screen.getByText("Comment three")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View all" })).toHaveAttribute(
      "href",
      "/community/posts/p1",
    );

    await user.click(
      screen.getByRole("button", { name: "View 1 more comment" }),
    );
    await waitFor(() =>
      expect(socialService.listPostComments).toHaveBeenNthCalledWith(
        3,
        session,
        "p1",
        { after: "cursor-3", limit: 10 },
      ),
    );

    expect(screen.getByText("Comment four")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /View .* comment/i }),
    ).not.toBeInTheDocument();
  });

  it("posts inline comments via Post button and Enter key, does not submit on Shift+Enter, and calls onCommentCreated", async () => {
    const user = userEvent.setup();
    const createdByButton = makeComment({
      id: "c-btn",
      author: { id: "u1", name: "Alice Example" },
      body: "Posted via button",
    });
    const createdByEnter = makeComment({
      id: "c-enter",
      author: { id: "u1", name: "Alice Example" },
      body: "Line one\nLine two",
    });

    vi.mocked(socialService.createComment)
      .mockResolvedValueOnce(createdByButton)
      .mockResolvedValueOnce(createdByEnter);

    const { props } = renderCard({
      post: makePost({ comment_count: 0, preview_comments: [] }),
    });

    const input = screen.getByRole("textbox", { name: "Write a comment" });
    const postBtn = screen.getByRole("button", { name: "Post" });
    expect(postBtn).toBeDisabled();

    // Submit via button click
    await user.type(input, "  Posted via button  ");
    expect(postBtn).toBeEnabled();
    await user.click(postBtn);

    await waitFor(() =>
      expect(socialService.createComment).toHaveBeenCalledWith(
        session,
        "p1",
        "Posted via button",
      ),
    );
    expect(props.onCommentCreated).toHaveBeenCalledWith("p1", createdByButton);
    expect(screen.getByText("Posted via button")).toBeInTheDocument();
    expect(input).toHaveValue("");
    expect(postBtn).toBeDisabled();

    // Shift+Enter inserts newline without submitting; Enter submits
    await user.type(input, "Line one{Shift>}{Enter}{/Shift}Line two");
    expect(socialService.createComment).toHaveBeenCalledTimes(1);
    expect(input).toHaveValue("Line one\nLine two");

    await user.keyboard("{Enter}");
    await waitFor(() =>
      expect(socialService.createComment).toHaveBeenNthCalledWith(
        2,
        session,
        "p1",
        "Line one\nLine two",
      ),
    );
    expect(props.onCommentCreated).toHaveBeenNthCalledWith(
      2,
      "p1",
      createdByEnter,
    );
    expect(screen.getByText(/Line one/)).toBeInTheDocument();
    expect(input).toHaveValue("");
  });

  it("shows role=alert with 401 Sign in link when inline comment creation fails", async () => {
    const user = userEvent.setup();
    vi.mocked(socialService.createComment).mockRejectedValueOnce(
      new SocialApiError("Unauthorized", 401, "unauthorized"),
    );

    renderCard();

    const input = screen.getByRole("textbox", { name: "Write a comment" });
    await user.type(input, "Hello");
    await user.click(screen.getByRole("button", { name: "Post" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "Your session has expired. Please sign in again.",
    );
    expect(within(alert).getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/login",
    );
  });

  it("renders overflow menu based on permissions, supports inline Edit with minimal patch, and triggers Delete", async () => {
    const user = userEvent.setup();
    const updatedPost = makePost({
      body: "Updated body text.",
      updated_at: "2026-12-01T11:00:00Z",
    });
    vi.mocked(socialService.updatePost).mockResolvedValueOnce(updatedPost);

    // Non-author regular user sees no overflow menu
    const { unmount: unmountNonAuthor } = renderCard({
      user: bobUser,
      post: makePost({ author: { id: "u1", name: "Alice Example" } }),
    });
    expect(
      screen.queryByRole("button", { name: "Post actions" }),
    ).not.toBeInTheDocument();
    unmountNonAuthor();

    // Platform admin sees Delete only (not Edit) on another user's post
    const { props: adminProps, unmount: unmountAdmin } = renderCard({
      user: adminUser,
      post: makePost({ author: { id: "u1", name: "Alice Example" } }),
    });
    await user.click(screen.getByRole("button", { name: "Post actions" }));
    expect(
      screen.queryByRole("menuitem", { name: "Edit" }),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole("menuitem", { name: "Delete" }));
    expect(adminProps.onRequestDeletePost).toHaveBeenCalledWith(adminProps.post);
    unmountAdmin();

    // Author sees both Edit and Delete, and can save body-only patch
    const { props: authorProps } = renderCard({
      user: aliceUser,
      post: makePost(),
    });
    await user.click(screen.getByRole("button", { name: "Post actions" }));
    expect(
      screen.getByRole("menuitem", { name: "Delete" }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("menuitem", { name: "Edit" }));

    // Overflow menu hidden while editing
    expect(
      screen.queryByRole("button", { name: "Post actions" }),
    ).not.toBeInTheDocument();

    const bodyInput = screen.getByLabelText("Post body");
    await user.clear(bodyInput);
    await user.type(bodyInput, "Updated body text.");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() =>
      expect(socialService.updatePost).toHaveBeenCalledWith(session, "p1", {
        body: "Updated body text.",
      }),
    );
    expect(authorProps.onPostUpdated).toHaveBeenCalledWith(updatedPost);
    expect(authorProps.onStatusNotice).toHaveBeenCalledWith("Post updated.");
    expect(screen.queryByLabelText("Post body")).not.toBeInTheDocument();
  });

  it("sends title-only patch, handles 401 edit error with Sign in link, and allows canceling edit", async () => {
    const user = userEvent.setup();
    const renamedPost = makePost({
      title: "New title",
      updated_at: "2026-12-01T11:05:00Z",
    });
    vi.mocked(socialService.updatePost)
      .mockRejectedValueOnce(new SocialApiError("Unauthorized", 401))
      .mockResolvedValueOnce(renamedPost);

    const { props } = renderCard();

    await user.click(screen.getByRole("button", { name: "Post actions" }));
    await user.click(screen.getByRole("menuitem", { name: "Edit" }));

    const titleInput = screen.getByLabelText("Title (optional)");
    await user.clear(titleInput);
    await user.type(titleInput, "New title");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "Your session has expired. Please sign in again.",
    );
    expect(within(alert).getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/login",
    );

    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() =>
      expect(socialService.updatePost).toHaveBeenLastCalledWith(session, "p1", {
        title: "New title",
      }),
    );
    expect(props.onPostUpdated).toHaveBeenCalledWith(renamedPost);

    // Re-enter edit and Cancel
    await user.click(screen.getByRole("button", { name: "Post actions" }));
    await user.click(screen.getByRole("menuitem", { name: "Edit" }));
    expect(screen.getByLabelText("Post body")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByLabelText("Post body")).not.toBeInTheDocument();
  });

  it("focuses the inline comment textarea when Comment action button is clicked, or links to detail when canComment is false", async () => {
    const user = userEvent.setup();
    const { unmount } = renderCard({ canComment: true });

    const commentBtn = screen.getByRole("button", { name: "Comment" });
    const textarea = screen.getByRole("textbox", { name: "Write a comment" });
    expect(textarea).not.toHaveFocus();

    await user.click(commentBtn);
    expect(textarea).toHaveFocus();
    unmount();

    renderCard({ canComment: false });
    expect(
      screen.queryByRole("textbox", { name: "Write a comment" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Comment" })).toHaveAttribute(
      "href",
      "/community/posts/p1",
    );
  });
});
