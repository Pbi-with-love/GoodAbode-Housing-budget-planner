import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { AuthContext, type AuthContextValue } from "../auth/AuthContext";
import type { AuthSession, UserRole } from "../lib/auth";
import Navigation from "./Navigation";

vi.mock("./MessageUnreadBadge", () => ({
  default: () => null,
}));

const baseSession: AuthSession = {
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

function makeAuth(role: UserRole | null): AuthContextValue {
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

  const user = { ...baseSession.user, role };
  return {
    session: { ...baseSession, user },
    user,
    isAuthenticated: true,
    login: async () => {},
    register: async () => {},
    logout: async () => {},
    updateProfile: async () => {},
  };
}

describe("Navigation — All homes link", () => {
  it.each<UserRole | null>([null, "tenant", "landlord", "admin"])(
    "shows All homes link pointing to /homes right after Explore for role=%s",
    (role) => {
      render(
        <AuthContext.Provider value={makeAuth(role)}>
          <MemoryRouter initialEntries={["/"]}>
            <Navigation />
          </MemoryRouter>
        </AuthContext.Provider>,
      );

      const nav = screen.getByRole("navigation", { name: "Main navigation" });
      const links = Array.from(nav.querySelectorAll<HTMLElement>("a"));
      const allHomesLink = screen.getByRole("link", { name: "All homes" });
      const exploreLink = screen.getByRole("link", { name: "Explore" });

      expect(allHomesLink).toHaveAttribute("href", "/homes");
      expect(links.indexOf(allHomesLink)).toBe(links.indexOf(exploreLink) + 1);
    },
  );
});
