import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { PostImage } from "../lib/social";
import PostImageGallery from "./PostImageGallery";

function makeImage(index: number, displayOrder = index): PostImage {
  const n = index + 1;
  return {
    id: `img-${n}`,
    urls: {
      thumb: `/media/posts/p1/img-${n}-thumb.webp`,
      medium: `/media/posts/p1/img-${n}-medium.webp`,
      large: `/media/posts/p1/img-${n}-large.webp`,
    },
    width: 1200 + n * 10,
    height: 900 + n * 10,
    display_order: displayOrder,
  };
}

describe("PostImageGallery", () => {
  it("returns null when images is empty", () => {
    const { container } = render(
      <PostImageGallery images={[]} variant="feed" />,
    );
    expect(container.firstChild).toBeNull();
  });

  it("renders width, height, alt, loading=lazy, and srcset in feed variant and sorts by display_order", () => {
    const images = [makeImage(1, 2), makeImage(0, 0), makeImage(2, 1)];
    const { container } = render(
      <PostImageGallery images={images} variant="feed" />,
    );

    const grid = container.querySelector(".post-gallery");
    expect(grid).toHaveClass("post-gallery--feed", "post-gallery--count-3");

    const rendered = screen.getAllByRole("img");
    expect(rendered).toHaveLength(3);

    // Sorted order: img-1 (order 0), img-3 (order 1), img-2 (order 2)
    expect(rendered[0]).toHaveAttribute("alt", "Photo 1 of 3");
    expect(rendered[0]).toHaveAttribute("src", "/media/posts/p1/img-1-thumb.webp");
    expect(rendered[0]).toHaveAttribute("width", "1210");
    expect(rendered[0]).toHaveAttribute("height", "910");
    expect(rendered[0]).toHaveAttribute("loading", "lazy");
    expect(rendered[0]).toHaveAttribute(
      "srcset",
      "/media/posts/p1/img-1-thumb.webp 320w, /media/posts/p1/img-1-medium.webp 1024w, /media/posts/p1/img-1-large.webp 1210w",
    );
    expect(rendered[0]).toHaveAttribute(
      "sizes",
      "(max-width: 720px) 100vw, 480px",
    );

    expect(rendered[1]).toHaveAttribute("alt", "Photo 2 of 3");
    expect(rendered[1]).toHaveAttribute("src", "/media/posts/p1/img-3-thumb.webp");

    expect(rendered[2]).toHaveAttribute("alt", "Photo 3 of 3");
    expect(rendered[2]).toHaveAttribute("src", "/media/posts/p1/img-2-thumb.webp");
  });

  it("uses medium src for single feed image and applies count classes for 1 to 4 images", () => {
    const { container, rerender } = render(
      <PostImageGallery images={[makeImage(0)]} variant="feed" />,
    );

    expect(container.querySelector(".post-gallery")).toHaveClass(
      "post-gallery--feed",
      "post-gallery--count-1",
    );
    expect(screen.getByRole("img")).toHaveAttribute(
      "src",
      "/media/posts/p1/img-1-medium.webp",
    );
    const smallImage: PostImage = { ...makeImage(0), width: 800, height: 600 };
    rerender(<PostImageGallery images={[smallImage]} variant="feed" />);
    expect(screen.getByRole("img")).toHaveAttribute(
      "srcset",
      "/media/posts/p1/img-1-thumb.webp 320w, /media/posts/p1/img-1-medium.webp 800w",
    );

    rerender(
      <PostImageGallery
        images={[makeImage(0), makeImage(1)]}
        variant="feed"
      />,
    );
    expect(container.querySelector(".post-gallery")).toHaveClass(
      "post-gallery--feed",
      "post-gallery--count-2",
    );

    rerender(
      <PostImageGallery
        images={[makeImage(0), makeImage(1), makeImage(2), makeImage(3)]}
        variant="feed"
      />,
    );
    expect(container.querySelector(".post-gallery")).toHaveClass(
      "post-gallery--feed",
      "post-gallery--count-4",
    );
  });

  it("renders medium src, detail class, and detail sizes in detail variant", () => {
    const images = [makeImage(0), makeImage(1)];
    const { container } = render(
      <PostImageGallery images={images} variant="detail" />,
    );

    expect(container.querySelector(".post-gallery")).toHaveClass(
      "post-gallery--detail",
      "post-gallery--count-2",
    );

    const rendered = screen.getAllByRole("img");
    expect(rendered).toHaveLength(2);
    for (const [idx, img] of rendered.entries()) {
      expect(img).toHaveAttribute(
        "src",
        `/media/posts/p1/img-${idx + 1}-medium.webp`,
      );
      expect(img).toHaveAttribute(
        "sizes",
        "(max-width: 720px) 100vw, 960px",
      );
      expect(img).toHaveAttribute("loading", "lazy");
      expect(img).toHaveAttribute("alt", `Photo ${idx + 1} of 2`);
      expect(img).toHaveAttribute(
        "srcset",
        `/media/posts/p1/img-${idx + 1}-thumb.webp 320w, /media/posts/p1/img-${idx + 1}-medium.webp 1024w, /media/posts/p1/img-${idx + 1}-large.webp ${1200 + (idx + 1) * 10}w`,
      );
    }

    expect(
      screen.getByRole("button", { name: "View photo 1 of 2 full size" }),
    ).toBeInTheDocument();
  });

  it("opens lightbox with large image, Open full size link, Previous/Next navigation, keyboard support, and focus restoration", async () => {
    const user = userEvent.setup();
    const images = [makeImage(0), makeImage(1), makeImage(2)];
    render(<PostImageGallery images={images} variant="detail" />);

    const firstTrigger = screen.getByRole("button", {
      name: "View photo 1 of 3 full size",
    });
    await user.click(firstTrigger);

    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAttribute("open");
    expect(within(dialog).getByText("Photo 1 of 3")).toBeInTheDocument();

    const fullLink = within(dialog).getByRole("link", {
      name: "Open full size",
    });
    expect(fullLink).toHaveAttribute("href", "/media/posts/p1/img-1-large.webp");
    expect(fullLink).toHaveAttribute("target", "_blank");
    expect(fullLink).toHaveAttribute("rel", "noopener noreferrer");

    const lightboxImg = within(dialog).getByRole("img", {
      name: "Photo 1 of 3",
    });
    expect(lightboxImg).toHaveAttribute(
      "src",
      "/media/posts/p1/img-1-large.webp",
    );
    expect(lightboxImg).toHaveAttribute("width", "1210");
    expect(lightboxImg).toHaveAttribute("height", "910");

    // Next button advances to photo 2
    await user.click(within(dialog).getByRole("button", { name: "Next" }));
    expect(within(dialog).getByText("Photo 2 of 3")).toBeInTheDocument();
    expect(
      within(dialog).getByRole("img", { name: "Photo 2 of 3" }),
    ).toHaveAttribute("src", "/media/posts/p1/img-2-large.webp");

    // Keyboard ArrowRight advances to photo 3
    await user.keyboard("{ArrowRight}");
    expect(within(dialog).getByText("Photo 3 of 3")).toBeInTheDocument();

    // Keyboard ArrowLeft returns to photo 2
    await user.keyboard("{ArrowLeft}");
    expect(within(dialog).getByText("Photo 2 of 3")).toBeInTheDocument();

    // Previous button returns to photo 1
    await user.click(within(dialog).getByRole("button", { name: "Previous" }));
    expect(within(dialog).getByText("Photo 1 of 3")).toBeInTheDocument();

    // Escape closes the lightbox and restores focus to the trigger
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.activeElement).toBe(firstTrigger);

    // Reopen second photo and close via Close button
    const secondTrigger = screen.getByRole("button", {
      name: "View photo 2 of 3 full size",
    });
    await user.click(secondTrigger);
    const dialog2 = screen.getByRole("dialog");
    expect(within(dialog2).getByText("Photo 2 of 3")).toBeInTheDocument();

    await user.click(within(dialog2).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.activeElement).toBe(secondTrigger);

    // Reopen and close via backdrop click
    await user.click(secondTrigger);
    const dialog3 = screen.getByRole("dialog");
    fireEvent.click(dialog3);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("hides Previous and Next buttons in lightbox when there is only one image", async () => {
    const user = userEvent.setup();
    render(<PostImageGallery images={[makeImage(0)]} variant="feed" />);

    await user.click(
      screen.getByRole("button", { name: "View photo 1 of 1 full size" }),
    );
    const dialog = screen.getByRole("dialog");
    expect(
      within(dialog).queryByRole("button", { name: "Previous" }),
    ).not.toBeInTheDocument();
    expect(
      within(dialog).queryByRole("button", { name: "Next" }),
    ).not.toBeInTheDocument();
  });
});
