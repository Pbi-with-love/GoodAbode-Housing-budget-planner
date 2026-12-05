import { useState } from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthSession } from "../lib/auth";
import {
  SocialApiError,
  type PostImage,
  type SocialGroup,
  type SocialPost,
} from "../lib/social";
import * as socialApi from "../services/socialService";
import JoinedGroupsRail from "./JoinedGroupsRail";
import PostComposerModal, {
  PostComposerTrigger,
  type PostComposerModalProps,
} from "./PostComposerModal";

vi.mock("../services/socialService", () => ({
  createPost: vi.fn(),
  uploadPostImage: vi.fn(),
}));

const session: AuthSession = {
  user: {
    id: "u1",
    name: "Alice Tenant",
    email: "alice@example.com",
    created_at: "2026-01-01T00:00:00Z",
    role: "tenant",
  },
  access_token: "token-u1",
  token_type: "Bearer",
  expires_at: "2027-01-01T00:00:00Z",
};

const createdPost: SocialPost = {
  id: "p-new",
  group_id: null,
  author: { id: "u1", name: "Alice Tenant" },
  title: "Neighborhood tip",
  body: "Recycling pickup moved to Friday.",
  comment_count: 0,
  reactions: {},
  my_reaction: null,
  images: [],
  created_at: "2026-12-01T10:00:00Z",
  updated_at: "2026-12-01T10:00:00Z",
};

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

function LoginProbe() {
  const location = useLocation();
  const state = location.state as { from?: string } | null;
  return <h1>Login from: {state?.from ?? "none"}</h1>;
}

function renderModal(overrides: Partial<PostComposerModalProps> = {}) {
  const props: PostComposerModalProps = {
    open: true,
    session,
    loginFrom: "/community",
    onClose: vi.fn(),
    onPostCreated: vi.fn(),
    onPostImageUploaded: vi.fn(),
    onStatusNotice: vi.fn(),
    ...overrides,
  };

  const result = render(
    <MemoryRouter initialEntries={["/community"]}>
      <Routes>
        <Route path="/community" element={<PostComposerModal {...props} />} />
        <Route path="/login" element={<LoginProbe />} />
        <Route path="/community/posts/:postId" element={<h1>Post detail</h1>} />
      </Routes>
    </MemoryRouter>,
  );

  return { ...result, props };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(socialApi.createPost).mockResolvedValue(createdPost);
});

describe("PostComposerTrigger", () => {
  it("renders avatar, Start a post button, and Photo button and invokes handlers", async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();
    const onOpenWithPhotos = vi.fn();

    const { container } = render(
      <PostComposerTrigger
        userName="Alice Tenant"
        onOpen={onOpen}
        onOpenWithPhotos={onOpenWithPhotos}
      />,
    );

    expect(container.querySelector(".user-avatar")).toHaveTextContent("AT");

    const startBtn = screen.getByRole("button", { name: "Start a post…" });
    const photoBtn = screen.getByRole("button", {
      name: "Add photos to a new post",
    });
    expect(photoBtn).toHaveTextContent("Photo");
    expect(photoBtn.querySelector("svg")).toBeInTheDocument();

    await user.click(startBtn);
    expect(onOpen).toHaveBeenCalledTimes(1);

    await user.click(photoBtn);
    expect(onOpenWithPhotos).toHaveBeenCalledTimes(1);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("supports custom placeholder and falls back Photo button to onOpen", async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();

    render(
      <PostComposerTrigger
        userName="Alice Tenant"
        placeholder="Share something with Runners…"
        onOpen={onOpen}
      />,
    );

    expect(
      screen.getByRole("button", { name: "Share something with Runners…" }),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: "Add photos to a new post" }),
    );
    expect(onOpen).toHaveBeenCalledTimes(1);
  });
});

describe("PostComposerModal", () => {
  it("returns null when closed", () => {
    renderModal({ open: false });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Post body")).not.toBeInTheDocument();
  });

  it("opens dialog, focuses input on open, and restores focus on close", async () => {
    const user = userEvent.setup();

    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <MemoryRouter initialEntries={["/community"]}>
          <PostComposerTrigger
            userName="Alice Tenant"
            onOpen={() => setOpen(true)}
          />
          <PostComposerModal
            open={open}
            session={session}
            loginFrom="/community"
            onClose={() => setOpen(false)}
            onPostCreated={vi.fn()}
            onPostImageUploaded={vi.fn()}
          />
        </MemoryRouter>
      );
    }

    render(<Harness />);
    const trigger = screen.getByRole("button", { name: "Start a post…" });
    await user.click(trigger);

    const dialog = screen.getByRole("dialog", { name: "Create a post" });
    expect(dialog).toHaveAttribute("open");
    expect(screen.getByLabelText("Title (optional)")).toHaveFocus();

    await user.click(screen.getByRole("button", { name: "Close composer" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it("publishes a general feed post without group_id and closes", async () => {
    const user = userEvent.setup();
    const { props } = renderModal();

    await user.type(
      screen.getByLabelText("Title (optional)"),
      "  Neighborhood tip  ",
    );
    await user.type(
      screen.getByLabelText("Post body"),
      "  Recycling pickup moved to Friday.  ",
    );
    await user.click(screen.getByRole("button", { name: "Publish post" }));

    await waitFor(() =>
      expect(socialApi.createPost).toHaveBeenCalledWith(session, {
        title: "Neighborhood tip",
        body: "Recycling pickup moved to Friday.",
      }),
    );
    const callPayload = vi.mocked(socialApi.createPost).mock.calls[0]?.[1];
    expect(callPayload).not.toHaveProperty("group_id");
    expect(props.onPostCreated).toHaveBeenCalledWith(createdPost);
    expect(props.onStatusNotice).toHaveBeenCalledWith("Post published.");
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it("publishes a group post with group_id and custom heading", async () => {
    const groupCreated: SocialPost = { ...createdPost, group_id: "g1" };
    vi.mocked(socialApi.createPost).mockResolvedValueOnce(groupCreated);

    const user = userEvent.setup();
    const { props } = renderModal({
      groupId: "g1",
      heading: "Post in Morning Runners",
    });

    expect(
      screen.getByRole("dialog", { name: "Post in Morning Runners" }),
    ).toBeInTheDocument();

    await user.type(screen.getByLabelText("Post body"), "Meet at 7am!");
    await user.click(screen.getByRole("button", { name: "Publish post" }));

    await waitFor(() =>
      expect(socialApi.createPost).toHaveBeenCalledWith(session, {
        title: null,
        body: "Meet at 7am!",
        group_id: "g1",
      }),
    );
    expect(props.onPostCreated).toHaveBeenCalledWith(groupCreated);
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it("validates empty or whitespace-only post body", async () => {
    const user = userEvent.setup();
    const { props } = renderModal();

    await user.type(screen.getByLabelText("Post body"), "   ");
    await user.click(screen.getByRole("button", { name: "Publish post" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Please write something before publishing.",
    );
    expect(socialApi.createPost).not.toHaveBeenCalled();
    expect(props.onClose).not.toHaveBeenCalled();
  });

  it("displays 401 session-expired alert with login link carrying loginFrom state", async () => {
    vi.mocked(socialApi.createPost).mockRejectedValueOnce(
      new SocialApiError("Unauthorized", 401, "unauthorized"),
    );

    const user = userEvent.setup();
    const { props } = renderModal({ loginFrom: "/community/groups/g1" });

    await user.type(screen.getByLabelText("Post body"), "Hello neighbors");
    await user.click(screen.getByRole("button", { name: "Publish post" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Your session has expired.");
    const signInLink = within(alert).getByRole("link", { name: "Sign in" });
    expect(signInLink).toHaveAttribute("href", "/login");
    expect(props.onClose).not.toHaveBeenCalled();

    await user.click(signInLink);
    expect(
      await screen.findByRole("heading", {
        name: "Login from: /community/groups/g1",
      }),
    ).toBeInTheDocument();
  });

  it("displays non-401 createPost error without closing", async () => {
    vi.mocked(socialApi.createPost).mockRejectedValueOnce(
      new SocialApiError("Group membership is required.", 403, "forbidden"),
    );

    const user = userEvent.setup();
    const { props } = renderModal();

    await user.type(screen.getByLabelText("Post body"), "Hello");
    await user.click(screen.getByRole("button", { name: "Publish post" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Group membership is required.",
    );
    expect(props.onClose).not.toHaveBeenCalled();
  });

  it("handles sequential image upload partial failure, keeps modal open, and closes after retry succeeds", async () => {
    const createObjectUrl = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValue("blob:preview");
    const revokeObjectUrl = vi
      .spyOn(URL, "revokeObjectURL")
      .mockImplementation(() => {});

    const callOrder: string[] = [];
    vi.mocked(socialApi.createPost).mockImplementationOnce(async () => {
      callOrder.push("createPost");
      return createdPost;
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
      const { props } = renderModal();

      await user.type(
        screen.getByLabelText("Post body"),
        "Sunny afternoon walk.",
      );
      const fileInput = screen.getByLabelText(/Add photos/i) as HTMLInputElement;
      const f1 = new File(["1"], "one.jpg", { type: "image/jpeg" });
      const f2 = new File(["2"], "two.png", { type: "image/png" });
      await user.upload(fileInput, [f1, f2]);
      await user.click(screen.getByRole("button", { name: "Publish post" }));

      expect(
        await screen.findByText(/Post published; 1 photo failed to upload\./i),
      ).toBeInTheDocument();
      expect(props.onPostCreated).toHaveBeenCalledWith(createdPost);
      expect(props.onPostImageUploaded).toHaveBeenCalledWith("p-new", img1);
      expect(props.onClose).not.toHaveBeenCalled();
      expect(screen.getByRole("link", { name: "Edit post" })).toHaveAttribute(
        "href",
        "/community/posts/p-new",
      );
      expect(callOrder).toEqual(["createPost", "upload1", "upload2-fail"]);

      await user.click(screen.getByRole("button", { name: "Retry" }));
      await waitFor(() =>
        expect(props.onPostImageUploaded).toHaveBeenCalledWith("p-new", img2),
      );
      expect(props.onStatusNotice).toHaveBeenCalledWith("All photos uploaded.");
      expect(props.onClose).toHaveBeenCalledTimes(1);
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

  it("dismisses partial failure state and closes the modal", async () => {
    const createObjectUrl = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValue("blob:preview");
    const revokeObjectUrl = vi
      .spyOn(URL, "revokeObjectURL")
      .mockImplementation(() => {});

    vi.mocked(socialApi.uploadPostImage).mockRejectedValueOnce(
      new SocialApiError("Too large", 413, "image_too_large"),
    );

    try {
      const user = userEvent.setup();
      const { props } = renderModal();

      await user.type(screen.getByLabelText("Post body"), "Photo post");
      const fileInput = screen.getByLabelText(/Add photos/i) as HTMLInputElement;
      await user.upload(
        fileInput,
        new File(["fail"], "fail.jpg", { type: "image/jpeg" }),
      );
      await user.click(screen.getByRole("button", { name: "Publish post" }));

      expect(
        await screen.findByText(/Post published; 1 photo failed to upload\./i),
      ).toBeInTheDocument();
      expect(props.onClose).not.toHaveBeenCalled();

      await user.click(screen.getByRole("button", { name: "Dismiss" }));
      expect(props.onClose).toHaveBeenCalledTimes(1);
    } finally {
      createObjectUrl.mockRestore();
      revokeObjectUrl.mockRestore();
    }
  });

  it("discards prior failed photo while preserving newly selected photo for a second post", async () => {
    const createObjectUrl = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValue("blob:preview");
    const revokeObjectUrl = vi
      .spyOn(URL, "revokeObjectURL")
      .mockImplementation(() => {});

    const firstPost: SocialPost = {
      ...createdPost,
      id: "p-first",
      body: "First post with failed photo.",
    };
    const secondPost: SocialPost = {
      ...createdPost,
      id: "p-second",
      body: "Second post with fresh photo.",
    };

    vi.mocked(socialApi.createPost)
      .mockResolvedValueOnce(firstPost)
      .mockResolvedValueOnce(secondPost);
    vi.mocked(socialApi.uploadPostImage)
      .mockRejectedValueOnce(
        new SocialApiError("Too large", 413, "image_too_large"),
      )
      .mockResolvedValueOnce(img1);

    try {
      const user = userEvent.setup();
      const { props } = renderModal();

      const fileInput = screen.getByLabelText(/Add photos/i) as HTMLInputElement;
      const failFile = new File(["fail"], "fail.jpg", { type: "image/jpeg" });
      await user.type(
        screen.getByLabelText("Post body"),
        "First post with failed photo.",
      );
      await user.upload(fileInput, failFile);
      await user.click(screen.getByRole("button", { name: "Publish post" }));

      expect(
        await screen.findByText(/Post published; 1 photo failed to upload\./i),
      ).toBeInTheDocument();
      expect(props.onClose).not.toHaveBeenCalled();

      const freshFile = new File(["fresh"], "fresh.png", { type: "image/png" });
      await user.upload(fileInput, freshFile);
      await user.type(
        screen.getByLabelText("Post body"),
        "Second post with fresh photo.",
      );
      await user.click(screen.getByRole("button", { name: "Publish post" }));

      await waitFor(() =>
        expect(socialApi.uploadPostImage).toHaveBeenLastCalledWith(
          session,
          "p-second",
          freshFile,
        ),
      );
      expect(props.onPostCreated).toHaveBeenNthCalledWith(1, firstPost);
      expect(props.onPostCreated).toHaveBeenNthCalledWith(2, secondPost);
      expect(props.onPostImageUploaded).toHaveBeenCalledWith("p-second", img1);
      expect(props.onStatusNotice).toHaveBeenCalledWith("Post published.");
      expect(props.onClose).toHaveBeenCalledTimes(1);
    } finally {
      createObjectUrl.mockRestore();
      revokeObjectUrl.mockRestore();
    }
  });

  it("closes on Escape, cancel event, backdrop click, and Close button, but ignores them while publishing", async () => {
    const user = userEvent.setup();
    const { props } = renderModal();
    const dialog = screen.getByRole("dialog");

    await user.keyboard("{Escape}");
    expect(props.onClose).toHaveBeenCalledTimes(1);

    fireEvent(dialog, new Event("cancel", { cancelable: true }));
    expect(props.onClose).toHaveBeenCalledTimes(2);

    // Clicking inside the dialog content does not trigger backdrop close
    await user.click(screen.getByLabelText("Title (optional)"));
    expect(props.onClose).toHaveBeenCalledTimes(2);

    // Clicking directly on the dialog backdrop calls onClose
    fireEvent.click(dialog);
    expect(props.onClose).toHaveBeenCalledTimes(3);

    await user.click(screen.getByRole("button", { name: "Close composer" }));
    expect(props.onClose).toHaveBeenCalledTimes(4);

    // While publishing is in flight, close actions are ignored
    let resolveCreate!: (post: SocialPost) => void;
    vi.mocked(socialApi.createPost).mockImplementationOnce(
      () =>
        new Promise<SocialPost>((resolve) => {
          resolveCreate = resolve;
        }),
    );

    await user.type(screen.getByLabelText("Post body"), "In-flight post");
    await user.click(screen.getByRole("button", { name: "Publish post" }));

    expect(
      screen.getByRole("button", { name: "Publishing…" }),
    ).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Close composer" }),
    ).toBeDisabled();

    await user.keyboard("{Escape}");
    fireEvent(dialog, new Event("cancel", { cancelable: true }));
    fireEvent.click(dialog);
    expect(props.onClose).toHaveBeenCalledTimes(4);

    resolveCreate(createdPost);
    await waitFor(() => expect(props.onClose).toHaveBeenCalledTimes(5));
  });
});

describe("JoinedGroupsRail", () => {
  it("shows an empty state with a link to find groups when none are joined", () => {
    render(
      <MemoryRouter>
        <JoinedGroupsRail groups={[]} />
      </MemoryRouter>,
    );
    const rail = screen.getByRole("complementary", { name: "Groups you joined" });
    expect(within(rail).getByText("You have not joined any groups yet.")).toBeInTheDocument();
    expect(within(rail).getByRole("link", { name: "Find a group" })).toHaveAttribute(
      "href",
      "/community/groups",
    );
  });

  it("renders joined group links, avatars, member counts, and See all my groups link", () => {
    const groups: SocialGroup[] = [
      {
        id: "g1",
        created_by: "u1",
        name: "Morning Runners",
        description: "6am jogs",
        created_at: "2026-10-01T00:00:00Z",
        updated_at: "2026-10-01T00:00:00Z",
        member_count: 1,
        my_role: "owner",
      },
      {
        id: "g2",
        created_by: "u2",
        name: "Garden Club",
        description: null,
        created_at: "2026-10-02T00:00:00Z",
        updated_at: "2026-10-02T00:00:00Z",
        member_count: 14,
        my_role: "member",
      },
    ];

    render(
      <MemoryRouter>
        <JoinedGroupsRail groups={groups} />
      </MemoryRouter>,
    );

    const rail = screen.getByRole("complementary", {
      name: "Groups you joined",
    });
    expect(
      within(rail).getByRole("heading", { name: "Groups you joined" }),
    ).toBeInTheDocument();

    const g1Link = within(rail).getByRole("link", { name: /Morning Runners/i });
    expect(g1Link).toHaveAttribute("href", "/community/groups/g1");
    expect(g1Link).toHaveTextContent("1 member");
    expect(g1Link.querySelector(".user-avatar")).toHaveTextContent("MR");

    const g2Link = within(rail).getByRole("link", { name: /Garden Club/i });
    expect(g2Link).toHaveAttribute("href", "/community/groups/g2");
    expect(g2Link).toHaveTextContent("14 members");
    expect(g2Link.querySelector(".user-avatar")).toHaveTextContent("GC");

    const allLink = within(rail).getByRole("link", {
      name: "See all my groups",
    });
    expect(allLink).toHaveAttribute("href", "/community/my-groups");
  });
});
