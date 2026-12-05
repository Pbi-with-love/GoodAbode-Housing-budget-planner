import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import Navigation from "./Navigation";
// @ts-expect-error vitest runs on Node; the app tsconfig carries no Node types
import { readFileSync } from "node:fs";

function renderNavigation(props: { transparent?: boolean; scrolled?: boolean } = {}) {
  return render(
    <MemoryRouter initialEntries={["/"]}>
      <Navigation {...props} />
    </MemoryRouter>,
  );
}

describe("Navigation", () => {
  it("renders without transparent mode by default", () => {
    renderNavigation();

    const header = screen.getByRole("banner");
    expect(header.className).toContain("site-header");
    expect(header.className).not.toContain("site-header--transparent");
  });

  it("adds transparent class when transparent prop is true", () => {
    renderNavigation({ transparent: true });

    const header = screen.getByRole("banner");
    expect(header.className).toContain("site-header--transparent");
  });

  it("adds scrolled class when transparent and scrolled", () => {
    renderNavigation({ transparent: true, scrolled: true });

    const header = screen.getByRole("banner");
    expect(header.className).toContain("site-header--scrolled");
  });

  it("does not add scrolled class when not transparent", () => {
    renderNavigation({ scrolled: true });

    const header = screen.getByRole("banner");
    expect(header.className).not.toContain("site-header--scrolled");
  });

  it("includes a Community link in main navigation", () => {
    renderNavigation();

    const link = screen.getByRole("link", { name: "Community" });
    expect(link).toHaveAttribute("href", "/community");
  });

  it("never hides a destination on narrow screens: links wrap instead of scrolling or disappearing", () => {
    const css = readFileSync("src/components/Navigation.css", "utf8");
    // jsdom does no layout, so guard the stylesheet rules; real widths are measured in a browser.
    expect(css).toMatch(/\.site-header nav \{[^}]*flex-wrap: wrap/);
    expect(css).not.toMatch(/display: none/);
    expect(css).not.toMatch(/overflow-x: auto/);
  });
});
