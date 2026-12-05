import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "../auth/AuthProvider";
import type { AuthSession } from "../lib/auth";
import { loginAccount } from "../services/authService";
import LoginPage from "./LoginPage";

vi.mock("../services/authService", () => ({
  readStoredSession: () => null,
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
    role: "tenant",
    created_at: "2026-01-01T00:00:00Z",
  },
  access_token: "token-123",
  token_type: "Bearer",
  expires_at: "2026-02-01T00:00:00Z",
};

function CurrentLocation() {
  const location = useLocation();

  return (
    <p data-testid="current-location">
      {location.pathname}
      {location.state ? `:${JSON.stringify(location.state)}` : ""}
    </p>
  );
}

type InitialEntry =
  | string
  | { pathname: string; state?: { from?: string } };

function renderLoginPage(initialEntry: InitialEntry = "/login") {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<CurrentLocation />} />
          <Route path="/budget" element={<CurrentLocation />} />
          <Route path="/register" element={<CurrentLocation />} />
          <Route path="/login" element={<LoginPage />} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe("LoginPage", () => {
  beforeEach(() => {
    vi.mocked(loginAccount).mockReset();
  });

  it("renders the login form", () => {
    renderLoginPage();

    expect(
      screen.getByRole("heading", { level: 1, name: "Log in" }),
    ).toBeInTheDocument();

    expect(screen.getByLabelText("Email")).toBeInTheDocument();
    expect(screen.getByLabelText("Password")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Show password" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Log in" })).toBeInTheDocument();
  });

  it("logs the user in and returns home", async () => {
    vi.mocked(loginAccount).mockResolvedValue(session);
    const user = userEvent.setup();

    renderLoginPage();

    await user.type(screen.getByLabelText("Email"), "test@example.com");
    await user.type(screen.getByLabelText("Password"), "password123");
    await user.click(screen.getByRole("button", { name: "Log in" }));

    expect(loginAccount).toHaveBeenCalledWith({
      email: "test@example.com",
      password: "password123",
    });

    expect(await screen.findByTestId("current-location")).toHaveTextContent(
      "/",
    );
  });

  it("validates email and password inline before submitting", async () => {
    const user = userEvent.setup();
    renderLoginPage();

    await user.click(screen.getByRole("button", { name: "Log in" }));

    expect(loginAccount).not.toHaveBeenCalled();
    expect(screen.getByText("Enter your email address.")).toBeInTheDocument();
    expect(screen.getByText("Enter your password.")).toBeInTheDocument();
  });

  it("toggles password visibility", async () => {
    const user = userEvent.setup();
    renderLoginPage();

    const passwordInput = screen.getByLabelText("Password");
    expect(passwordInput).toHaveAttribute("type", "password");

    await user.click(screen.getByRole("button", { name: "Show password" }));
    expect(passwordInput).toHaveAttribute("type", "text");
  });

  it("shows the server error when login fails", async () => {
    vi.mocked(loginAccount).mockRejectedValue(
      new Error("Email or password is incorrect."),
    );
    const user = userEvent.setup();

    renderLoginPage();

    await user.type(screen.getByLabelText("Email"), "test@example.com");
    await user.type(screen.getByLabelText("Password"), "wrong-password");
    await user.click(screen.getByRole("button", { name: "Log in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Email or password is incorrect.",
    );
  });

  it("forwards redirect state to the register link", async () => {
    const user = userEvent.setup();
    renderLoginPage({ pathname: "/login", state: { from: "/budget" } });

    await user.click(screen.getByRole("link", { name: "Create an account" }));

    expect(await screen.findByTestId("current-location")).toHaveTextContent(
      '/register:{"from":"/budget"}',
    );
  });
});
