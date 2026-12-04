import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthSession } from "../lib/auth";
import {
  MAX_POST_IMAGE_BYTES,
  SOCIAL_ERROR_MESSAGES,
  SocialApiError,
  type PostImage,
} from "../lib/social";
import * as socialService from "../services/socialService";
import PostImagePicker, { usePostImageComposer } from "./PostImagePicker";

vi.mock("../services/socialService", () => ({
  uploadPostImage: vi.fn(),
  deletePostImage: vi.fn(),
  reorderPostImages: vi.fn(),
}));

const SESSION: AuthSession = {
  user: {
    id: "user-1",
    name: "Test User",
    email: "test@example.com",
    created_at: "2026-01-01T00:00:00Z",
    role: "tenant",
  },
  access_token: "token-123",
  token_type: "Bearer",
  expires_at: "2027-01-01T00:00:00Z",
};

function makeFile(name: string, type = "image/jpeg", size = 1024): File {
  const file = new File(["x"], name, { type });
  Object.defineProperty(file, "size", { value: size });
  return file;
}

function makeUploadedImage(id: string, order: number): PostImage {
  return {
    id,
    urls: {
      thumb: `/media/posts/post-1/${id}-thumb.webp`,
      medium: `/media/posts/post-1/${id}-medium.webp`,
      large: `/media/posts/post-1/${id}-large.webp`,
    },
    width: 800,
    height: 600,
    display_order: order,
  };
}

function PickerHarness({ postId = "post-1" }: { postId?: string }) {
  const composer = usePostImageComposer();
  return (
    <div>
      <PostImagePicker
        items={composer.items}
        onAddFiles={composer.addFiles}
        onRemoveItem={composer.removeItem}
        onRetryItem={(id) => void composer.retryFailed(SESSION, id)}
        onRetryAll={() => void composer.retryFailed(SESSION)}
        validationErrors={composer.validationErrors}
        disabled={composer.uploading}
      />
      <button
        type="button"
        onClick={() => void composer.uploadForPost(SESSION, postId)}
      >
        Upload queued
      </button>
    </div>
  );
}

describe("PostImagePicker and usePostImageComposer", () => {
  let blobCounter = 0;
  let createObjectURLMock: ReturnType<typeof vi.fn<(obj: Blob | MediaSource) => string>>;
  let revokeObjectURLMock: ReturnType<typeof vi.fn<(url: string) => void>>;

  beforeEach(() => {
    vi.resetAllMocks();
    blobCounter = 0;
    createObjectURLMock = vi.fn(() => {
      blobCounter += 1;
      return `blob:preview-${blobCounter}`;
    });
    revokeObjectURLMock = vi.fn();
    vi.stubGlobal("URL", {
      ...URL,
      createObjectURL: createObjectURLMock,
      revokeObjectURL: revokeObjectURLMock,
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("rejects 5th file, unsupported MIME type, and files over 10 MB on the client", () => {
    render(<PickerHarness />);
    const input = screen.getByLabelText(/Photos \(0\/4\)/i);

    const files = [
      makeFile("one.jpg"),
      makeFile("two.png", "image/png"),
      makeFile("three.webp", "image/webp"),
      makeFile("four.heic", "image/heic"),
      makeFile("five.jpg"),
      makeFile("notes.txt", "text/plain"),
      makeFile("huge.jpg", "image/jpeg", MAX_POST_IMAGE_BYTES + 1),
    ];

    fireEvent.change(input, { target: { files } });

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent(SOCIAL_ERROR_MESSAGES.image_limit);
    expect(alert).toHaveTextContent(
      `notes.txt: ${SOCIAL_ERROR_MESSAGES.unsupported_image_type}`,
    );
    expect(alert).toHaveTextContent(
      `huge.jpg: ${SOCIAL_ERROR_MESSAGES.image_too_large}`,
    );

    // Exactly 4 valid files accepted and file input is now disabled at limit
    expect(screen.getAllByRole("img")).toHaveLength(4);
    expect(input).toBeDisabled();
    expect(createObjectURLMock).toHaveBeenCalledTimes(4);
  });

  it("creates preview URLs and revokes them on remove and unmount", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<PickerHarness />);
    const input = screen.getByLabelText(/Photos \(0\/4\)/i);

    fireEvent.change(input, {
      target: { files: [makeFile("a.jpg"), makeFile("b.jpg")] },
    });

    expect(createObjectURLMock).toHaveBeenCalledTimes(2);
    expect(screen.getByAltText("a.jpg")).toHaveAttribute(
      "src",
      "blob:preview-1",
    );
    expect(screen.getByAltText("b.jpg")).toHaveAttribute(
      "src",
      "blob:preview-2",
    );

    await user.click(screen.getByRole("button", { name: "Remove a.jpg" }));
    expect(revokeObjectURLMock).toHaveBeenCalledWith("blob:preview-1");
    expect(screen.queryByAltText("a.jpg")).not.toBeInTheDocument();

    unmount();
    expect(revokeObjectURLMock).toHaveBeenCalledWith("blob:preview-2");
  });

  it("uploads sequentially, preserves failed items with mapped errors, and supports retrying failed uploads", async () => {
    const uploadMock = vi.mocked(socialService.uploadPostImage);
    const callOrder: string[] = [];

    let resolveFirst!: (value: PostImage) => void;
    const firstPromise = new Promise<PostImage>((resolve) => {
      resolveFirst = resolve;
    });

    uploadMock
      .mockImplementationOnce(async (_session, _postId, file) => {
        callOrder.push(`start:${file.name}`);
        const img = await firstPromise;
        callOrder.push(`end:${file.name}`);
        return img;
      })
      .mockImplementationOnce(async (_session, _postId, file) => {
        callOrder.push(`start:${file.name}`);
        throw new SocialApiError("Too big", 413, "image_too_large");
      })
      .mockImplementationOnce(async (_session, _postId, file) => {
        callOrder.push(`retry:${file.name}`);
        return makeUploadedImage("img-2", 1);
      });

    const { result } = renderHook(() => usePostImageComposer());

    act(() => {
      result.current.addFiles([makeFile("first.jpg"), makeFile("second.jpg")]);
    });

    expect(result.current.items).toHaveLength(2);
    const onImageUploaded = vi.fn();

    let uploadPromise!: Promise<{ uploaded: PostImage[]; failedCount: number }>;
    act(() => {
      uploadPromise = result.current.uploadForPost(
        SESSION,
        "post-42",
        onImageUploaded,
      );
    });

    // Sequential check: second file must not start before first resolves
    expect(uploadMock).toHaveBeenCalledTimes(1);
    expect(callOrder).toEqual(["start:first.jpg"]);
    expect(result.current.uploading).toBe(true);

    resolveFirst(makeUploadedImage("img-1", 0));

    let summary!: { uploaded: PostImage[]; failedCount: number };
    await act(async () => {
      summary = await uploadPromise;
    });

    expect(callOrder).toEqual([
      "start:first.jpg",
      "end:first.jpg",
      "start:second.jpg",
    ]);
    expect(summary).toEqual({
      uploaded: [makeUploadedImage("img-1", 0)],
      failedCount: 1,
      remainingFailedCount: 1,
    });
    expect(onImageUploaded).toHaveBeenCalledWith(makeUploadedImage("img-1", 0));

    // Succeeded preview URL revoked and item removed; failed item kept with mapped error
    expect(revokeObjectURLMock).toHaveBeenCalledWith("blob:preview-1");
    expect(revokeObjectURLMock).not.toHaveBeenCalledWith("blob:preview-2");
    expect(result.current.failedPostId).toBe("post-42");
    expect(result.current.items).toHaveLength(1);
    expect(result.current.items[0]).toMatchObject({
      status: "error",
      error: SOCIAL_ERROR_MESSAGES.image_too_large,
    });

    // Retry failed item
    const failedId = result.current.items[0].id;
    let retrySummary!: { uploaded: PostImage[]; failedCount: number };
    await act(async () => {
      retrySummary = await result.current.retryFailed(
        SESSION,
        failedId,
        onImageUploaded,
      );
    });

    expect(retrySummary).toEqual({
      uploaded: [makeUploadedImage("img-2", 1)],
      failedCount: 0,
      remainingFailedCount: 0,
    });
    expect(revokeObjectURLMock).toHaveBeenCalledWith("blob:preview-2");
    expect(result.current.items).toHaveLength(0);
    expect(result.current.failedPostId).toBeNull();
    expect(onImageUploaded).toHaveBeenCalledWith(makeUploadedImage("img-2", 1));
  });

  it("renders per-file error and Retry button in picker UI", async () => {
    const user = userEvent.setup();
    const uploadMock = vi.mocked(socialService.uploadPostImage);
    uploadMock
      .mockRejectedValueOnce(new SocialApiError("Bad type", 415, "unsupported_image_type"))
      .mockResolvedValueOnce(makeUploadedImage("img-ok", 0));

    render(<PickerHarness postId="post-99" />);
    const input = screen.getByLabelText(/Photos \(0\/4\)/i);
    fireEvent.change(input, { target: { files: [makeFile("bad.jpg")] } });

    await user.click(screen.getByRole("button", { name: "Upload queued" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      SOCIAL_ERROR_MESSAGES.unsupported_image_type,
    );

    const retryBtn = screen.getByRole("button", { name: "Retry" });
    await user.click(retryBtn);

    expect(uploadMock).toHaveBeenCalledTimes(2);
    expect(screen.queryByAltText("bad.jpg")).not.toBeInTheDocument();
  });
});
