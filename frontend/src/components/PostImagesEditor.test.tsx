import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthSession } from "../lib/auth";
import {
  MAX_POST_IMAGE_BYTES,
  SOCIAL_ERROR_MESSAGES,
  SocialApiError,
  type PostImage,
} from "../lib/social";
import * as socialService from "../services/socialService";
import PostImagesEditor from "./PostImagesEditor";

vi.mock("../services/socialService", () => ({
  uploadPostImage: vi.fn(),
  deletePostImage: vi.fn(),
  reorderPostImages: vi.fn(),
}));

const SESSION: AuthSession = {
  user: {
    id: "user-1",
    name: "Author",
    email: "author@example.com",
    created_at: "2026-01-01T00:00:00Z",
    role: "tenant",
  },
  access_token: "token-abc",
  token_type: "Bearer",
  expires_at: "2027-01-01T00:00:00Z",
};

function makeImage(id: string, displayOrder: number): PostImage {
  return {
    id,
    urls: {
      thumb: `/media/posts/post-1/${id}-thumb.webp`,
      medium: `/media/posts/post-1/${id}-medium.webp`,
      large: `/media/posts/post-1/${id}-large.webp`,
    },
    width: 800,
    height: 600,
    display_order: displayOrder,
  };
}

function makeFile(name: string, type = "image/jpeg", size = 2048): File {
  const file = new File(["img"], name, { type });
  Object.defineProperty(file, "size", { value: size });
  return file;
}

describe("PostImagesEditor", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders current images sorted by display_order with Cover badge and reorder/delete controls", () => {
    const images = [makeImage("img-2", 1), makeImage("img-1", 0)];
    render(
      <PostImagesEditor
        session={SESSION}
        postId="post-1"
        images={images}
        onImagesChange={vi.fn()}
      />,
    );

    const items = screen.getAllByRole("listitem");
    expect(items).toHaveLength(2);

    expect(within(items[0]).getByAltText("Photo 1 of 2")).toHaveAttribute(
      "src",
      "/media/posts/post-1/img-1-thumb.webp",
    );
    expect(within(items[0]).getByText("Cover")).toBeInTheDocument();
    expect(
      within(items[0]).getByRole("button", { name: "Move first" }),
    ).toBeDisabled();
    expect(
      within(items[0]).getByRole("button", { name: "Move earlier" }),
    ).toBeDisabled();
    expect(
      within(items[0]).getByRole("button", { name: "Move later" }),
    ).toBeEnabled();

    expect(within(items[1]).getByAltText("Photo 2 of 2")).toHaveAttribute(
      "src",
      "/media/posts/post-1/img-2-thumb.webp",
    );
    expect(within(items[1]).queryByText("Cover")).not.toBeInTheDocument();
    expect(
      within(items[1]).getByRole("button", { name: "Move first" }),
    ).toBeEnabled();
    expect(
      within(items[1]).getByRole("button", { name: "Move earlier" }),
    ).toBeEnabled();
    expect(
      within(items[1]).getByRole("button", { name: "Move later" }),
    ).toBeDisabled();
  });

  it("adds valid files sequentially, updates onImagesChange after each upload, and rejects invalid files client-side", async () => {
    const uploadMock = vi.mocked(socialService.uploadPostImage);
    const onImagesChange = vi.fn();
    const existing = [makeImage("img-1", 0)];

    const callOrder: string[] = [];
    let resolveFirst!: (img: PostImage) => void;
    const firstPromise = new Promise<PostImage>((resolve) => {
      resolveFirst = resolve;
    });

    uploadMock
      .mockImplementationOnce(async (_s, _p, file) => {
        callOrder.push(`start:${file.name}`);
        const img = await firstPromise;
        callOrder.push(`end:${file.name}`);
        return img;
      })
      .mockImplementationOnce(async (_s, _p, file) => {
        callOrder.push(`start:${file.name}`);
        return makeImage("img-3", 2);
      });

    render(
      <PostImagesEditor
        session={SESSION}
        postId="post-1"
        images={existing}
        onImagesChange={onImagesChange}
      />,
    );

    const input = screen.getByLabelText("Add photos");
    const files = [
      makeFile("ok1.jpg"),
      makeFile("ok2.png", "image/png"),
      makeFile("bad.txt", "text/plain"),
      makeFile("huge.jpg", "image/jpeg", MAX_POST_IMAGE_BYTES + 1),
    ];

    fireEvent.change(input, { target: { files } });

    expect(screen.getByRole("status")).toHaveTextContent("Uploading photos…");
    expect(uploadMock).toHaveBeenCalledTimes(1);
    expect(callOrder).toEqual(["start:ok1.jpg"]);

    resolveFirst(makeImage("img-2", 1));

    await waitFor(() => {
      expect(uploadMock).toHaveBeenCalledTimes(2);
    });

    expect(callOrder).toEqual(["start:ok1.jpg", "end:ok1.jpg", "start:ok2.png"]);
    expect(onImagesChange).toHaveBeenNthCalledWith(1, [
      existing[0],
      makeImage("img-2", 1),
    ]);
    expect(onImagesChange).toHaveBeenNthCalledWith(2, [
      existing[0],
      makeImage("img-2", 1),
      makeImage("img-3", 2),
    ]);

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent(
      `bad.txt: ${SOCIAL_ERROR_MESSAGES.unsupported_image_type}`,
    );
    expect(alert).toHaveTextContent(
      `huge.jpg: ${SOCIAL_ERROR_MESSAGES.image_too_large}`,
    );
  });

  it("maps backend error codes for image_limit, image_too_large, unsupported_image_type, and invalid_image_order", async () => {
    const user = userEvent.setup();
    const uploadMock = vi.mocked(socialService.uploadPostImage);
    const reorderMock = vi.mocked(socialService.reorderPostImages);

    uploadMock
      .mockRejectedValueOnce(new SocialApiError("limit", 409, "image_limit"))
      .mockRejectedValueOnce(new SocialApiError("large", 413, "image_too_large"))
      .mockRejectedValueOnce(
        new SocialApiError("type", 415, "unsupported_image_type"),
      );
    reorderMock.mockRejectedValueOnce(
      new SocialApiError("order", 400, "invalid_image_order"),
    );

    const images = [makeImage("img-1", 0), makeImage("img-2", 1)];
    render(
      <PostImagesEditor
        session={SESSION}
        postId="post-1"
        images={images}
        onImagesChange={vi.fn()}
      />,
    );

    const input = screen.getByLabelText("Add photos");
    fireEvent.change(input, {
      target: { files: [makeFile("a.jpg"), makeFile("b.jpg")] },
    });

    await waitFor(() => {
      const alert = screen.getByRole("alert");
      expect(alert).toHaveTextContent(SOCIAL_ERROR_MESSAGES.image_limit);
      expect(alert).toHaveTextContent(SOCIAL_ERROR_MESSAGES.image_too_large);
    });

    fireEvent.change(input, { target: { files: [makeFile("c.jpg")] } });
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        SOCIAL_ERROR_MESSAGES.unsupported_image_type,
      );
    });

    const secondItem = screen.getAllByRole("listitem")[1];
    await user.click(
      within(secondItem).getByRole("button", { name: "Move first" }),
    );

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        SOCIAL_ERROR_MESSAGES.invalid_image_order,
      );
    });
  });

  it("calls reorderPostImages with [targetId, ...rest] on Move first and swaps on Move earlier/later", async () => {
    const user = userEvent.setup();
    const reorderMock = vi.mocked(socialService.reorderPostImages);
    const onImagesChange = vi.fn();

    const images = [
      makeImage("img-1", 0),
      makeImage("img-2", 1),
      makeImage("img-3", 2),
    ];
    const reorderedFirst = [
      makeImage("img-3", 0),
      makeImage("img-1", 1),
      makeImage("img-2", 2),
    ];
    reorderMock.mockResolvedValueOnce(reorderedFirst);

    render(
      <PostImagesEditor
        session={SESSION}
        postId="post-1"
        images={images}
        onImagesChange={onImagesChange}
      />,
    );

    const items = screen.getAllByRole("listitem");
    await user.click(
      within(items[2]).getByRole("button", { name: "Move first" }),
    );

    expect(reorderMock).toHaveBeenCalledWith(SESSION, "post-1", [
      "img-3",
      "img-1",
      "img-2",
    ]);
    await waitFor(() => {
      expect(onImagesChange).toHaveBeenCalledWith(reorderedFirst);
    });

    // Move earlier on item 1 swaps index 0 and 1
    const swapped = [
      makeImage("img-2", 0),
      makeImage("img-1", 1),
      makeImage("img-3", 2),
    ];
    reorderMock.mockResolvedValueOnce(swapped);
    await user.click(
      within(items[1]).getByRole("button", { name: "Move earlier" }),
    );

    expect(reorderMock).toHaveBeenLastCalledWith(SESSION, "post-1", [
      "img-2",
      "img-1",
      "img-3",
    ]);

    // Move later on item 0 swaps index 0 and 1
    reorderMock.mockResolvedValueOnce(swapped);
    await user.click(
      within(items[0]).getByRole("button", { name: "Move later" }),
    );
    expect(reorderMock).toHaveBeenLastCalledWith(SESSION, "post-1", [
      "img-2",
      "img-1",
      "img-3",
    ]);
  });

  it("disables Add photos when already at MAX_IMAGES_PER_POST and rejects extra files client-side", () => {
    const uploadMock = vi.mocked(socialService.uploadPostImage);
    const threeImages = [
      makeImage("img-1", 0),
      makeImage("img-2", 1),
      makeImage("img-3", 2),
    ];

    const { rerender } = render(
      <PostImagesEditor
        session={SESSION}
        postId="post-1"
        images={threeImages}
        onImagesChange={vi.fn()}
      />,
    );

    const input = screen.getByLabelText("Add photos");
    expect(input).toBeEnabled();

    fireEvent.change(input, {
      target: { files: [makeFile("extra1.jpg"), makeFile("extra2.jpg")] },
    });
    expect(screen.getByRole("alert")).toHaveTextContent(
      SOCIAL_ERROR_MESSAGES.image_limit,
    );
    expect(uploadMock).toHaveBeenCalledTimes(1);

    rerender(
      <PostImagesEditor
        session={SESSION}
        postId="post-1"
        images={[...threeImages, makeImage("img-4", 3)]}
        onImagesChange={vi.fn()}
      />,
    );
    expect(screen.getByLabelText("Add photos")).toBeDisabled();
  });

  it("shows mapped delete error inside CommunityConfirmDialog when deletePostImage fails", async () => {
    const user = userEvent.setup();
    const deleteMock = vi.mocked(socialService.deletePostImage);
    deleteMock.mockRejectedValueOnce(
      new SocialApiError("Missing", 404, "image_not_found"),
    );

    render(
      <PostImagesEditor
        session={SESSION}
        postId="post-1"
        images={[makeImage("img-1", 0)]}
        onImagesChange={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Delete" }));
    const dialog = screen.getByRole("dialog");
    await user.click(
      within(dialog).getByRole("button", { name: "Delete photo" }),
    );

    await waitFor(() => {
      expect(within(dialog).getByRole("alert")).toHaveTextContent(
        SOCIAL_ERROR_MESSAGES.image_not_found,
      );
    });
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("opens CommunityConfirmDialog on Delete, deletes on confirm, and re-indexes remaining images", async () => {
    const user = userEvent.setup();
    const deleteMock = vi.mocked(socialService.deletePostImage);
    deleteMock.mockResolvedValueOnce(undefined);
    const onImagesChange = vi.fn();

    const images = [
      makeImage("img-1", 0),
      makeImage("img-2", 1),
      makeImage("img-3", 2),
    ];

    render(
      <PostImagesEditor
        session={SESSION}
        postId="post-1"
        images={images}
        onImagesChange={onImagesChange}
      />,
    );

    const items = screen.getAllByRole("listitem");
    await user.click(within(items[0]).getByRole("button", { name: "Delete" }));

    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Delete photo?")).toBeInTheDocument();
    expect(
      within(dialog).getByText(
        "This permanently removes the photo from this post.",
      ),
    ).toBeInTheDocument();

    // Cancel does not call deletePostImage
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(deleteMock).not.toHaveBeenCalled();

    // Reopen and confirm delete
    await user.click(within(items[0]).getByRole("button", { name: "Delete" }));
    const dialog2 = screen.getByRole("dialog");
    await user.click(
      within(dialog2).getByRole("button", { name: "Delete photo" }),
    );

    await waitFor(() => {
      expect(deleteMock).toHaveBeenCalledWith(SESSION, "post-1", "img-1");
    });

    expect(onImagesChange).toHaveBeenCalledWith([
      { ...images[1], display_order: 0 },
      { ...images[2], display_order: 1 },
    ]);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
