import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import LandingPage from "./LandingPage";

function CurrentLocation() {
  const location = useLocation();

  return (
    <p data-testid="current-location">
      {location.pathname}
      {location.search}
    </p>
  );
}

function renderLandingPage() {
  return render(
    <MemoryRouter initialEntries={["/"]}>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/explore" element={<CurrentLocation />} />
      </Routes>
    </MemoryRouter>,
  );
}

// Mock IntersectionObserver for nav scroll tests
type IntersectionCallback = (entries: IntersectionObserverEntry[]) => void;
let observerCallback: IntersectionCallback | null = null;
let observerDisconnect: ReturnType<typeof vi.fn>;

beforeEach(() => {
  observerDisconnect = vi.fn();
  observerCallback = null;

  class MockIntersectionObserver {
    root = null;
    rootMargin = "";
    thresholds: number[] = [];

    constructor(callback: IntersectionCallback) {
      observerCallback = callback;
    }

    observe = vi.fn();
    unobserve = vi.fn();
    disconnect = observerDisconnect;
    takeRecords = vi.fn(() => [] as IntersectionObserverEntry[]);
  }

  vi.stubGlobal("IntersectionObserver", MockIntersectionObserver);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function simulateScrollPastHero() {
  if (!observerCallback) throw new Error("IntersectionObserver not set up");
  act(() => {
    observerCallback!([{ isIntersecting: false } as IntersectionObserverEntry]);
  });
}

function simulateScrollBackToHero() {
  if (!observerCallback) throw new Error("IntersectionObserver not set up");
  act(() => {
    observerCallback!([{ isIntersecting: true } as IntersectionObserverEntry]);
  });
}

describe("LandingPage", () => {
  it("renders the hero headline", () => {
    renderLandingPage();

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      /Find your home/,
    );
  });

  it("renders the navigation", () => {
    renderLandingPage();

    expect(
      screen.getByRole("navigation", { name: "Main navigation" }),
    ).toBeInTheDocument();
  });

  it("renders the hero search bar", () => {
    renderLandingPage();

    expect(
      screen.getByPlaceholderText("Which area should we start in?"),
    ).toBeInTheDocument();
  });

  it("links the navigation Explore action to the Explore page", () => {
    renderLandingPage();

    expect(screen.getByRole("link", { name: "Explore" })).toHaveAttribute(
      "href",
      "/explore",
    );
  });

  it("navigates to /explore?location={value} from hero search", async () => {
    const user = userEvent.setup();

    renderLandingPage();

    await user.type(
      screen.getByPlaceholderText("Which area should we start in?"),
      "Hervanta",
    );

    await user.click(screen.getByRole("button", { name: "Search" }));

    expect(screen.getByTestId("current-location")).toHaveTextContent(
      "/explore?location=Hervanta",
    );
  });

  it("shows all three comparison steps", () => {
    renderLandingPage();

    expect(
      screen.getByRole("heading", { name: "Choose a location" }),
    ).toBeInTheDocument();

    expect(
      screen.getByRole("heading", { name: "Add your destination" }),
    ).toBeInTheDocument();

    expect(
      screen.getByRole("heading", { name: "Compare monthly costs" }),
    ).toBeInTheDocument();
  });

  describe("nav scroll behavior", () => {
    it("has transparent nav by default (hero in view)", () => {
      renderLandingPage();

      const header = screen.getByRole("banner");
      expect(header.className).toContain("site-header--transparent");
      expect(header.className).not.toContain("site-header--scrolled");
    });

    it("adds scrolled class when hero leaves viewport", () => {
      renderLandingPage();

      simulateScrollPastHero();

      const header = screen.getByRole("banner");
      expect(header.className).toContain("site-header--scrolled");
    });

    it("removes scrolled class when hero re-enters viewport", () => {
      renderLandingPage();

      simulateScrollPastHero();
      simulateScrollBackToHero();

      const header = screen.getByRole("banner");
      expect(header.className).not.toContain("site-header--scrolled");
    });
  });
});
