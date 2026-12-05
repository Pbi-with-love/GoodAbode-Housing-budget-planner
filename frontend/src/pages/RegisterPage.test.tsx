import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "../auth/AuthProvider";
import type { AuthSession } from "../lib/auth";
import { registerAccount, storeSession } from "../services/authService";
import RegisterPage from "./RegisterPage";

vi.mock("../services/authService", () => ({
  readStoredSession: () => null,
  storeSession: vi.fn(),
  clearStoredSession: vi.fn(),
  loginAccount: vi.fn(),
  registerAccount: vi.fn(),
  revokeSession: vi.fn(),
}));

const tenantSession: AuthSession = {
  user: {
    id: "user-1",
    name: "Test Tenant",
    email: "tenant@example.com",
    role: "tenant",
    created_at: "2026-01-01T00:00:00Z",
  },
  access_token: "token-tenant",
  token_type: "Bearer",
  expires_at: "2026-02-01T00:00:00Z",
};

const landlordSession: AuthSession = {
  user: {
    id: "user-2",
    name: "Test Landlord",
    email: "landlord@example.com",
    role: "landlord",
    created_at: "2026-01-01T00:00:00Z",
  },
  access_token: "token-landlord",
  token_type: "Bearer",
  expires_at: "2026-02-01T00:00:00Z",
};

function CurrentLocation() {
  const location = useLocation();

  return (
    <p data-testid="current-location">
      {location.pathname}
      {location.search}
    </p>
  );
}

type InitialEntry =
  | string
  | { pathname: string; search?: string; state?: { from?: string } };

function renderRegisterPage(initialEntry: InitialEntry = "/register") {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<CurrentLocation />} />
          <Route path="/explore" element={<CurrentLocation />} />
          <Route path="/housing" element={<CurrentLocation />} />
          <Route path="/listings/:id" element={<CurrentLocation />} />
          <Route path="/login" element={<CurrentLocation />} />
          <Route path="/register" element={<RegisterPage />} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe("RegisterPage", () => {
  beforeEach(() => {
    vi.mocked(registerAccount).mockReset();
    vi.mocked(storeSession).mockReset();
  });

  it("renders the registration form with default tenant role selected", () => {
    renderRegisterPage();

    expect(
      screen.getByRole("heading", { level: 1, name: "Create an account" }),
    ).toBeInTheDocument();

    expect(
      screen.getByRole("group", { name: "How will you use GoodAbode?" }),
    ).toBeInTheDocument();

    const tenantRadio = screen.getByRole("radio", {
      name: /I'm looking for a home/i,
    });
    const landlordRadio = screen.getByRole("radio", {
      name: /I'm renting out a home/i,
    });

    expect(tenantRadio).toBeChecked();
    expect(landlordRadio).not.toBeChecked();

    expect(screen.getByLabelText("Name")).toBeInTheDocument();
    expect(screen.getByLabelText("Email")).toBeInTheDocument();
    expect(screen.getByLabelText("Password")).toBeInTheDocument();
    expect(screen.getByText("Use 8 to 128 characters.")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Show password" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Create account" }),
    ).toBeInTheDocument();
  });

  it("preselects landlord when ?role=landlord is in the URL", () => {
    renderRegisterPage("/register?role=landlord");

    expect(
      screen.getByRole("radio", { name: /I'm renting out a home/i }),
    ).toBeChecked();
    expect(
      screen.getByRole("radio", { name: /I'm looking for a home/i }),
    ).not.toBeChecked();
  });

  it("ignores invalid role query params and defaults to tenant", () => {
    renderRegisterPage("/register?role=admin");

    expect(
      screen.getByRole("radio", { name: /I'm looking for a home/i }),
    ).toBeChecked();
  });

  it("supports keyboard arrow navigation between role radios", async () => {
    const user = userEvent.setup();
    renderRegisterPage();

    const tenantRadio = screen.getByRole("radio", {
      name: /I'm looking for a home/i,
    });
    const landlordRadio = screen.getByRole("radio", {
      name: /I'm renting out a home/i,
    });

    tenantRadio.focus();
    expect(tenantRadio).toHaveFocus();

    await user.keyboard("{ArrowRight}");
    expect(landlordRadio).toBeChecked();
    expect(landlordRadio).toHaveFocus();

    await user.keyboard("{ArrowLeft}");
    expect(tenantRadio).toBeChecked();
    expect(tenantRadio).toHaveFocus();
  });

  it("registers a tenant with role payload, stores session, and redirects to /explore", async () => {
    vi.mocked(registerAccount).mockResolvedValue(tenantSession);
    const user = userEvent.setup();

    renderRegisterPage();

    await user.type(screen.getByLabelText("Name"), "  Test Tenant  ");
    await user.type(screen.getByLabelText("Email"), " tenant@example.com ");
    await user.type(screen.getByLabelText("Password"), "password123");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    expect(registerAccount).toHaveBeenCalledWith({
      name: "Test Tenant",
      email: "tenant@example.com",
      password: "password123",
      role: "tenant",
    });

    expect(storeSession).toHaveBeenCalledWith(tenantSession);
    expect(await screen.findByTestId("current-location")).toHaveTextContent(
      "/explore",
    );
  });

  it("redirects a newly registered tenant back to the page they came from", async () => {
    vi.mocked(registerAccount).mockResolvedValue(tenantSession);
    const user = userEvent.setup();

    renderRegisterPage({
      pathname: "/register",
      state: { from: "/listings/apt-42" },
    });

    await user.type(screen.getByLabelText("Name"), "Test Tenant");
    await user.type(screen.getByLabelText("Email"), "tenant@example.com");
    await user.type(screen.getByLabelText("Password"), "password123");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    expect(await screen.findByTestId("current-location")).toHaveTextContent(
      "/listings/apt-42",
    );
  });

  it("registers a landlord with role payload, stores landlord session, and redirects to /housing", async () => {
    vi.mocked(registerAccount).mockResolvedValue(landlordSession);
    const user = userEvent.setup();

    renderRegisterPage({
      pathname: "/register",
      state: { from: "/listings/apt-42" },
    });

    await user.click(
      screen.getByRole("radio", { name: /I'm renting out a home/i }),
    );
    await user.type(screen.getByLabelText("Name"), "Test Landlord");
    await user.type(screen.getByLabelText("Email"), "landlord@example.com");
    await user.type(screen.getByLabelText("Password"), "password123");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    expect(registerAccount).toHaveBeenCalledWith({
      name: "Test Landlord",
      email: "landlord@example.com",
      password: "password123",
      role: "landlord",
    });

    expect(storeSession).toHaveBeenCalledWith(landlordSession);
    expect(await screen.findByTestId("current-location")).toHaveTextContent(
      "/housing",
    );
  });

  it("validates name, email, and password rules inline before submitting", async () => {
    const user = userEvent.setup();
    renderRegisterPage();

    await user.click(screen.getByRole("button", { name: "Create account" }));

    expect(registerAccount).not.toHaveBeenCalled();
    expect(screen.getByText("Enter your name.")).toBeInTheDocument();
    expect(screen.getByText("Enter your email address.")).toBeInTheDocument();
    expect(screen.getByText("Create a password.")).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toHaveFocus();

    await user.type(screen.getByLabelText("Name"), "a".repeat(101));
    expect(
      screen.getByText("Name must be 100 characters or fewer."),
    ).toBeInTheDocument();

    await user.clear(screen.getByLabelText("Name"));
    await user.type(screen.getByLabelText("Name"), "Aino Virtanen");
    expect(screen.queryByText(/Name must be/)).not.toBeInTheDocument();

    await user.type(screen.getByLabelText("Email"), "not-an-email");
    expect(
      screen.getByText("Enter a valid email address."),
    ).toBeInTheDocument();

    await user.clear(screen.getByLabelText("Email"));
    await user.type(screen.getByLabelText("Email"), "aino@example.com");
    expect(
      screen.queryByText("Enter a valid email address."),
    ).not.toBeInTheDocument();

    await user.type(screen.getByLabelText("Password"), "short");
    expect(
      screen.getByText("Password must be at least 8 characters."),
    ).toBeInTheDocument();

    await user.clear(screen.getByLabelText("Password"));
    await user.type(screen.getByLabelText("Password"), "p".repeat(129));
    expect(
      screen.getByText("Password must be 128 characters or fewer."),
    ).toBeInTheDocument();
  });

  it("toggles password visibility with accessible button state", async () => {
    const user = userEvent.setup();
    renderRegisterPage();

    const passwordInput = screen.getByLabelText("Password");
    const toggle = screen.getByRole("button", { name: "Show password" });

    expect(passwordInput).toHaveAttribute("type", "password");
    expect(toggle).toHaveAttribute("aria-pressed", "false");

    await user.click(toggle);
    expect(passwordInput).toHaveAttribute("type", "text");
    expect(
      screen.getByRole("button", { name: "Hide password" }),
    ).toHaveAttribute("aria-pressed", "true");
  });

  it("maps duplicate email server errors and offers a login recovery link", async () => {
    vi.mocked(registerAccount).mockRejectedValue(
      new Error("A user with this email already exists."),
    );
    const user = userEvent.setup();

    renderRegisterPage();

    await user.type(screen.getByLabelText("Name"), "Test User");
    await user.type(screen.getByLabelText("Email"), "test@example.com");
    await user.type(screen.getByLabelText("Password"), "password123");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "An account with this email already exists.",
    );
    expect(
      screen.getByRole("link", { name: "Log in instead" }),
    ).toHaveAttribute("href", "/login");
    expect(screen.getByLabelText("Email")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
  });

  it("disables submit and shows loading state while registering", async () => {
    let resolveRegister!: (value: AuthSession) => void;
    vi.mocked(registerAccount).mockReturnValue(
      new Promise<AuthSession>((resolve) => {
        resolveRegister = resolve;
      }),
    );

    const user = userEvent.setup();
    renderRegisterPage();

    await user.type(screen.getByLabelText("Name"), "Test Tenant");
    await user.type(screen.getByLabelText("Email"), "tenant@example.com");
    await user.type(screen.getByLabelText("Password"), "password123");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    const submittingButton = screen.getByRole("button", {
      name: "Creating account…",
    });
    expect(submittingButton).toBeDisabled();
    expect(submittingButton).toHaveAttribute("aria-busy", "true");

    resolveRegister(tenantSession);
    expect(await screen.findByTestId("current-location")).toHaveTextContent(
      "/explore",
    );
  });
});
