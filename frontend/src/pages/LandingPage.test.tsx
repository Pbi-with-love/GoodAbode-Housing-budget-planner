import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import LandingPage from "./LandingPage";

function renderLandingPage() {
  return render(
    <MemoryRouter>
      <LandingPage />
    </MemoryRouter>,
  );
}

describe("LandingPage", () => {
  it("renders successfully", () => {
    renderLandingPage();

    expect(
      screen.getByRole("navigation", { name: "Main navigation" }),
    ).toBeInTheDocument();

    expect(screen.getByRole("link", { name: "GoodCode" })).toHaveAttribute(
      "href",
      "/",
    );
  });

  it("shows the hero heading", () => {
    renderLandingPage();

    expect(
      screen.getByRole("heading", {
        name: "Find housing that fits your budget",
      }),
    ).toBeInTheDocument();
  });

  it("links the main navigation Explore action to /explore", () => {
    renderLandingPage();

    const navigation = screen.getByRole("navigation", {
      name: /main navigation/i,
    });

    expect(
      within(navigation).getByRole("link", { name: /explore/i }),
    ).toHaveAttribute("href", "/explore");
  });

  it("shows a hero Start exploring CTA linking to /explore", () => {
    renderLandingPage();

    const hero = screen
      .getByRole("heading", { name: "Find housing that fits your budget" })
      .closest("section");

    expect(hero).not.toBeNull();

    const cta = within(hero as HTMLElement).getByRole("link", {
      name: "Start exploring",
    });

    expect(cta).toHaveAttribute("href", "/explore");
  });

  it("renders the How It Works section", () => {
    renderLandingPage();

    expect(
      screen.getByRole("heading", {
        name: "A clearer view of your housing costs",
      }),
    ).toBeInTheDocument();
  });

  it("shows all three steps", () => {
    renderLandingPage();

    expect(
      screen.getByRole("heading", { name: "Set your budget" }),
    ).toBeInTheDocument();

    expect(
      screen.getByRole("heading", { name: "Add housing costs" }),
    ).toBeInTheDocument();

    expect(
      screen.getByRole("heading", { name: "Check affordability" }),
    ).toBeInTheDocument();
  });

  it("links the How it works action to the How It Works section", () => {
    renderLandingPage();

    const howItWorksLink = screen.getByRole("link", {
      name: "How it works",
    });

    expect(howItWorksLink).toHaveAttribute("href", "#how-it-works");

    const section = screen
      .getByRole("heading", {
        name: "A clearer view of your housing costs",
      })
      .closest("section");

    expect(section).toHaveAttribute("id", "how-it-works");
  });

  it("shows a bottom Start exploring CTA that also links to /explore", () => {
    renderLandingPage();

    const section = screen
      .getByRole("heading", {
        name: "A clearer view of your housing costs",
      })
      .closest("section");

    expect(section).not.toBeNull();

    const cta = within(section as HTMLElement).getByRole("link", {
      name: "Start exploring",
    });

    expect(cta).toHaveAttribute("href", "/explore");
  });

  it("exposes two Start exploring actions, both pointing to /explore", () => {
    renderLandingPage();

    const ctas = screen.getAllByRole("link", {
      name: "Start exploring",
    });

    expect(ctas).toHaveLength(2);

    ctas.forEach((cta) => {
      expect(cta).toHaveAttribute("href", "/explore");
    });
  });
});