import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "../auth/AuthProvider";
import type { AuthSession } from "../lib/auth";
import { readStoredSession } from "../services/authService";
import AccountPage from "./AccountPage";

vi.mock("../services/authService", () => ({
  readStoredSession: vi.fn(() => null),
  storeSession: () => {},
  clearStoredSession: () => {},
  loginAccount: vi.fn(),
  registerAccount: vi.fn(),
  revokeSession: vi.fn(),
}));

const session: AuthSession = {
  user: {
    id: "user-1",
    name: "Test User",
    email: "test@example.com",
    created_at: "2026-01-01T00:00:00Z",
  },
  access_token: "token-123",
  token_type: "Bearer",
  expires_at: "2026-02-01T00:00:00Z",
};

function renderAccountPage() {
  return render(
    <MemoryRouter initialEntries={["/account"]}>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<p data-testid="home">Home</p>} />
          <Route path="/account" element={<AccountPage />} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe("AccountPage", () => {
  beforeEach(() => {
    vi.mocked(readStoredSession).mockReturnValue(session);
  });

  it("shows the sign-in prompt when logged out", () => {
    vi.mocked(readStoredSession).mockReturnValue(null);

    renderAccountPage();

    expect(
      screen.getByRole("heading", { name: "You are not signed in" }),
    ).toBeInTheDocument();
  });

  it("shows the signed-in user's details", () => {
    renderAccountPage();

    expect(
      screen.getByRole("heading", { name: "Your account" }),
    ).toBeInTheDocument();
    expect(screen.getByText("test@example.com")).toBeInTheDocument();
  });

  it("logs out and returns home", async () => {
    const user = userEvent.setup();

    renderAccountPage();

    const main = screen.getByRole("main");
    await user.click(within(main).getByRole("button", { name: "Log out" }));

    expect(await screen.findByTestId("home")).toBeInTheDocument();
  });
});
