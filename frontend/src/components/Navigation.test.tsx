import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { AuthContext, type AuthContextValue } from "../auth/AuthContext";
import type { AuthSession, UserRole } from "../lib/auth";
import Navigation from "./Navigation";
// @ts-expect-error vitest runs on Node; the app tsconfig carries no Node types
import { readFileSync } from "node:fs";

vi.mock("./MessageUnreadBadge", () => ({
  default: () => null,
}));

const mockSession: AuthSession = {
  user: {
    id: "user-1",
    name: "Test User",
    email: "test@example.com",
    created_at: "2026-01-01T00:00:00Z",
  },
  access_token: "test-token",
  token_type: "Bearer",
  expires_at: "2026-12-31T00:00:00Z",
};

function authValue(role?: UserRole | null): AuthContextValue {
  if (!role) {
    return {
      session: null,
      user: null,
      isAuthenticated: false,
      login: async () => {},
      register: async () => {},
      logout: async () => {},
      updateProfile: async () => {},
    };
  }

  const user = { ...mockSession.user, role };
  return {
    session: { ...mockSession, user },
    user,
    isAuthenticated: true,
    login: async () => {},
    register: async () => {},
    logout: async () => {},
    updateProfile: async () => {},
  };
}

function renderNavigation(
  props: { transparent?: boolean; scrolled?: boolean } = {},
  role: UserRole | null = null,
) {
  return render(
    <AuthContext.Provider value={authValue(role)}>
      <MemoryRouter initialEntries={["/"]}>
        <Navigation {...props} />
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

describe("Navigation", () => {
  it("renders without transparent mode by default", () => {
    renderNavigation();

    const header = screen.getByRole("banner");
    expect(header.className).toContain("site-header");
    expect(header.className).not.toContain("site-header--transparent");
  });

  it("adds transparent class when transparent prop is true", () => {
    renderNavigation({ transparent: true });

    const header = screen.getByRole("banner");
    expect(header.className).toContain("site-header--transparent");
  });

  it("adds scrolled class when transparent and scrolled", () => {
    renderNavigation({ transparent: true, scrolled: true });

    const header = screen.getByRole("banner");
    expect(header.className).toContain("site-header--scrolled");
  });

  it("does not add scrolled class when not transparent", () => {
    renderNavigation({ scrolled: true });

    const header = screen.getByRole("banner");
    expect(header.className).not.toContain("site-header--scrolled");
  });

  it("includes a Community link in main navigation", () => {
    renderNavigation();

    const link = screen.getByRole("link", { name: "Community" });
    expect(link).toHaveAttribute("href", "/community");
  });

  it("never hides a destination on narrow screens: links wrap instead of scrolling or disappearing", () => {
    const css = readFileSync("src/components/Navigation.css", "utf8");
    // jsdom does no layout, so guard the stylesheet rules; real widths are measured in a browser.
    expect(css).toMatch(/\.site-header nav \{[^}]*flex-wrap: wrap/);
    expect(css).not.toMatch(/display: none/);
    expect(css).not.toMatch(/overflow-x: auto/);
  });

  it("hides Housing link for signed-out visitors while keeping Explore", () => {
    renderNavigation({}, null);

    expect(screen.queryByRole("link", { name: "Housing" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Explore" })).toHaveAttribute("href", "/explore");
  });

  it("hides Housing link for tenants while keeping Explore", () => {
    renderNavigation({}, "tenant");

    expect(screen.queryByRole("link", { name: "Housing" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Explore" })).toHaveAttribute("href", "/explore");
  });

  it("shows Housing link for landlords", () => {
    renderNavigation({}, "landlord");

    expect(screen.getByRole("link", { name: "Housing" })).toHaveAttribute("href", "/housing");
    expect(screen.queryByRole("link", { name: "Admin" })).not.toBeInTheDocument();
  });

  it("shows Housing and Admin links for admins", () => {
    renderNavigation({}, "admin");

    expect(screen.getByRole("link", { name: "Housing" })).toHaveAttribute("href", "/housing");
    expect(screen.getByRole("link", { name: "Admin" })).toHaveAttribute("href", "/admin");
  });
});
