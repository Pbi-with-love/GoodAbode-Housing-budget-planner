// @ts-expect-error vitest runs on Node; the app tsconfig carries no Node types
import { readFileSync } from "node:fs";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "../auth/AuthProvider";
import type { AuthSession } from "../lib/auth";
import { registerAccount, storeSession } from "../services/authService";
import RegisterPage from "./RegisterPage";

const authCss: string = readFileSync("src/pages/AuthPages.css", "utf8");
const indexCss: string = readFileSync("src/index.css", "utf8");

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

  it("renders a single site header and keeps role cards outside the brand scrim", () => {
    const { container } = renderRegisterPage();

    expect(screen.getAllByRole("banner")).toHaveLength(1);
    const brandPanel = container.querySelector(".auth-brand");
    const cards = container.querySelectorAll(".auth-role-card");
    expect(cards).toHaveLength(2);
    for (const card of cards) {
      expect(brandPanel?.contains(card)).toBe(false);
    }
  });
});

function parseTokens(cssBlock: string): Record<string, string> {
  const tokens: Record<string, string> = {};
  for (const match of cssBlock.matchAll(/(--[a-z0-9-]+):\s*([^;]+);/gi)) {
    tokens[match[1]] = match[2].trim();
  }
  return tokens;
}

function hexContrast(hexA: string, hexB: string): number {
  const toLum = (hex: string) => {
    const clean = hex.replace("#", "");
    const channels = [0, 2, 4].map((offset) => {
      const value = parseInt(clean.slice(offset, offset + 2), 16) / 255;
      return value <= 0.03928
        ? value / 12.92
        : ((value + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  };
  const lumA = toLum(hexA);
  const lumB = toLum(hexB);
  return (Math.max(lumA, lumB) + 0.05) / (Math.min(lumA, lumB) + 0.05);
}

describe("AuthPages role card contrast and theme-switch regression", () => {
  it("maintains >= 4.5:1 text contrast on both role cards in light and dark modes", () => {
    const [lightSection, darkSection = ""] = indexCss.split(
      "@media (prefers-color-scheme: dark)",
    );
    const light = parseTokens(lightSection);
    const dark = { ...light, ...parseTokens(darkSection) };

    // Light mode: unselected card on --panel, hover on --surface-subtle, selected on --accent-bg
    expect(hexContrast(light["--text-h"], light["--panel"])).toBeGreaterThanOrEqual(4.5);
    expect(hexContrast(light["--text-muted"], light["--panel"])).toBeGreaterThanOrEqual(4.5);
    expect(hexContrast(light["--text-h"], light["--surface-subtle"])).toBeGreaterThanOrEqual(4.5);
    expect(hexContrast(light["--text-muted"], light["--surface-subtle"])).toBeGreaterThanOrEqual(4.5);
    expect(hexContrast(light["--text-h"], light["--accent-bg"])).toBeGreaterThanOrEqual(4.5);
    expect(hexContrast(light["--text-muted"], light["--accent-bg"])).toBeGreaterThanOrEqual(4.5);

    // Dark mode: unselected card on --bg, hover on --surface-subtle, selected on --accent-bg
    expect(hexContrast(dark["--text-h"], dark["--bg"])).toBeGreaterThanOrEqual(4.5);
    expect(hexContrast(dark["--text-muted"], dark["--bg"])).toBeGreaterThanOrEqual(4.5);
    expect(hexContrast(dark["--text-h"], dark["--surface-subtle"])).toBeGreaterThanOrEqual(4.5);
    expect(hexContrast(dark["--text-muted"], dark["--surface-subtle"])).toBeGreaterThanOrEqual(4.5);
    expect(hexContrast(dark["--text-h"], dark["--accent-bg"])).toBeGreaterThanOrEqual(4.5);
    expect(hexContrast(dark["--text-muted"], dark["--accent-bg"])).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps the brand scrim clipped inside .auth-brand and avoids background/color transitions on auth controls", () => {
    const rule = (selector: RegExp) => {
      const match = authCss.match(selector)?.[0];
      expect(match, `expected CSS rule matching ${selector}`).toBeTruthy();
      return match!;
    };

    const brandRule = rule(/\.auth-brand\s*\{[^}]*\}/);
    expect(brandRule).toContain("position: relative");
    expect(brandRule).toContain("overflow: hidden");

    const roleCardRule = rule(/\.auth-role-card\s*\{[^}]*\}/);
    const iconRule = rule(/\.auth-role-card__icon\s*\{[^}]*\}/);
    const indicatorRule = rule(/\.auth-role-card__indicator\s*\{[^}]*\}/);
    const inputRule = rule(/\.auth-input\s*\{[^}]*\}/);
    const submitRule = rule(/\.auth-form__submit\s*\{[^}]*\}/);
    const toggleRule = rule(/\.auth-password-toggle\s*\{[^}]*\}/);

    expect(roleCardRule).not.toContain("background-color");
    expect(iconRule).not.toContain("transition:");
    expect(indicatorRule).not.toContain("background-color");
    expect(inputRule).not.toContain("background-color");
    expect(submitRule).not.toContain("background-color");
    expect(toggleRule).not.toContain("transition:");
  });
});
