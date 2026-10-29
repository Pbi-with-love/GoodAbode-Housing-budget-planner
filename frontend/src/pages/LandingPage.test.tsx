import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { describe, expect, it } from "vitest";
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

describe("LandingPage", () => {
  it("renders the main landing-page structure", () => {
    renderLandingPage();

    expect(
      screen.getByRole("navigation", { name: "Main navigation" }),
    ).toBeInTheDocument();

    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();

    expect(
      screen.getByRole("form", { name: "Housing search" }),
    ).toBeInTheDocument();

    expect(
      screen.getByRole("heading", {
        name: "See the costs behind each housing option",
      }),
    ).toBeInTheDocument();
  });

  it("links the navigation Explore action to the Explore page", () => {
    renderLandingPage();

    expect(screen.getByRole("link", { name: "Explore" })).toHaveAttribute(
      "href",
      "/explore",
    );
  });

  it("sends the selected location and destination to Explore", async () => {
    const user = userEvent.setup();

    renderLandingPage();

    await user.type(
      screen.getByRole("combobox", { name: "Housing location" }),
      "Hervanta",
    );

    await user.selectOptions(
      screen.getByRole("combobox", { name: "Destination" }),
      "tuni-hervanta",
    );

    await user.click(screen.getByRole("button", { name: "Compare" }));

    expect(screen.getByTestId("current-location")).toHaveTextContent(
      "/explore?location=Hervanta&destination=tuni-hervanta",
    );
  });

  it("filters Tampere place suggestions and searches for the selected place", async () => {
    const user = userEvent.setup();

    renderLandingPage();

    const locationInput = screen.getByRole("combobox", {
      name: "Housing location",
    });
    await user.type(locationInput, "ii");

    expect(
      screen.getByRole("option", { name: "Iidesaukio" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("option", { name: "Iidesranta" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("option", { name: "Sorin aukio" }),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole("option", { name: "Iidesranta" }));
    expect(locationInput).toHaveValue("Iidesranta");

    await user.click(screen.getByRole("button", { name: "Compare" }));

    expect(screen.getByTestId("current-location")).toHaveTextContent(
      "/explore?location=Iidesranta",
    );
  });

  it("shows all three comparison steps", () => {
    renderLandingPage();

    expect(
      screen.getByRole("heading", { name: "Choose a location" }),
    ).toBeInTheDocument();

    expect(
      screen.getByRole("heading", { name: "Set a housing budget" }),
    ).toBeInTheDocument();

    expect(
      screen.getByRole("heading", { name: "Compare monthly costs" }),
    ).toBeInTheDocument();
  });
});
