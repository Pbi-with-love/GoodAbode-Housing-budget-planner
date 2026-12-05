import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { describe, expect, it } from "vitest";
import SignInRequired from "./SignInRequired";

function Target() {
  const location = useLocation();
  return <p>{`${location.pathname} from ${location.state?.from}`}</p>;
}

function setup() {
  render(
    <MemoryRouter initialEntries={["/messages/new?listing=1#top"]}>
      <Routes>
        <Route path="/messages/new" element={<SignInRequired title="Messages" text="Sign in to contact landlords." />} />
        <Route path="*" element={<Target />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("SignInRequired", () => {
  it("shows the page title and what signing in unlocks", () => {
    setup();
    expect(screen.getByRole("heading", { level: 1, name: "Messages" })).toBeInTheDocument();
    expect(screen.getByText("Sign in to contact landlords.")).toBeInTheDocument();
  });

  it.each([
    ["Sign in", "/login"],
    ["Create an account", "/register"],
  ])("%s goes to %s and remembers the current page", async (name, path) => {
    setup();
    const link = screen.getByRole("link", { name });
    expect(link).toHaveAttribute("href", path);
    await userEvent.click(link);
    expect(screen.getByText(`${path} from /messages/new?listing=1#top`)).toBeInTheDocument();
  });
});
