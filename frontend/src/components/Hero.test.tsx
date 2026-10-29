import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { describe, expect, it } from "vitest";
import Hero from "./Hero";

function CurrentLocation() {
  const location = useLocation();
  return (
    <p data-testid="current-location">
      {location.pathname}
      {location.search}
    </p>
  );
}

function renderHero() {
  return render(
    <MemoryRouter initialEntries={["/"]}>
      <Routes>
        <Route path="/" element={<Hero />} />
        <Route path="/explore" element={<CurrentLocation />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("Hero", () => {
  it("renders the headline with both lines", () => {
    renderHero();

    expect(
      screen.getByRole("heading", { level: 1 }),
    ).toHaveTextContent(/Find your home/);
    expect(
      screen.getByRole("heading", { level: 1 }),
    ).toHaveTextContent(/in Tampere/);
  });

  it("renders the subheadline", () => {
    renderHero();

    expect(
      screen.getByText(
        "Compare rent, utilities, and internet — see the real monthly cost before you move.",
      ),
    ).toBeInTheDocument();
  });

  it("renders a search input with placeholder", () => {
    renderHero();

    expect(
      screen.getByPlaceholderText("Which area should we start in?"),
    ).toBeInTheDocument();
  });

  it("navigates to /explore?location={value} on search submit", async () => {
    const user = userEvent.setup();
    renderHero();

    await user.type(
      screen.getByPlaceholderText("Which area should we start in?"),
      "Hervanta",
    );

    await user.click(screen.getByRole("button", { name: "Search" }));

    expect(screen.getByTestId("current-location")).toHaveTextContent(
      "/explore?location=Hervanta",
    );
  });

  it("navigates to /explore without query when search is empty", async () => {
    const user = userEvent.setup();
    renderHero();

    await user.click(screen.getByRole("button", { name: "Search" }));

    expect(screen.getByTestId("current-location")).toHaveTextContent(
      "/explore",
    );
  });

  it("renders a hero background image", () => {
    renderHero();

    const img = screen.getByAltText("A studio apartment in Finland");
    expect(img).toBeInTheDocument();
    expect(img).toHaveAttribute(
      "src",
      "https://picsum.photos/id/887/1920/1080",
    );
  });
});
