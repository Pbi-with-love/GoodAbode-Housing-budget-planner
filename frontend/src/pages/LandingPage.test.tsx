import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, it, expect } from "vitest";
import LandingPage from "./LandingPage";

describe("LandingPage", () => {
  it("introduces the application and links to Explore", () => {
    render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>,
    );
    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();

    const navigation = screen.getByRole("navigation", {
      name: /main navigation/i,
    });

    expect(
      within(navigation).getByRole("link", { name: /explore/i }),
    ).toHaveAttribute("href", "/explore");

    const exploreLinks = screen
      .getAllByRole("link")
      .filter((link) => link.getAttribute("href") === "/explore");

    expect(exploreLinks.length).toBeGreaterThan(0);
  });
});
