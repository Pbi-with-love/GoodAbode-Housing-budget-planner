import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "../auth/AuthProvider";
import type { AuthSession } from "../lib/auth";
import type { Budget } from "../lib/budget";
import { readStoredSession } from "../services/authService";
import {
  fetchBudget,
  removeBudget,
  saveBudget,
} from "../services/budgetService";
import BudgetPage from "./BudgetPage";

vi.mock("../services/authService", () => ({
  readStoredSession: vi.fn(() => null),
  storeSession: () => {},
  clearStoredSession: () => {},
  loginAccount: vi.fn(),
  registerAccount: vi.fn(),
  revokeSession: vi.fn(),
}));

vi.mock("../services/budgetService", () => ({
  fetchBudget: vi.fn(),
  saveBudget: vi.fn(),
  removeBudget: vi.fn(),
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

const budget: Budget = {
  id: "budget-1",
  user_id: "user-1",
  amount: 1500,
};

function renderBudgetPage() {
  return render(
    <MemoryRouter initialEntries={["/budget"]}>
      <AuthProvider>
        <BudgetPage />
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe("BudgetPage", () => {
  beforeEach(() => {
    vi.mocked(readStoredSession).mockReturnValue(session);
    vi.mocked(fetchBudget).mockReset();
    vi.mocked(saveBudget).mockReset();
    vi.mocked(removeBudget).mockReset();
  });

  it("shows the sign-in prompt when logged out", () => {
    vi.mocked(readStoredSession).mockReturnValue(null);

    renderBudgetPage();

    expect(
      screen.getByRole("heading", { name: "Set your monthly housing budget" }),
    ).toBeInTheDocument();
  });

  it("loads and displays the current budget", async () => {
    vi.mocked(fetchBudget).mockResolvedValue(budget);

    renderBudgetPage();

    expect(
      await screen.findByText("Current budget: €1500.00 / month"),
    ).toBeInTheDocument();
  });

  it("saves a monthly budget", async () => {
    vi.mocked(fetchBudget).mockResolvedValue(null);
    vi.mocked(saveBudget).mockResolvedValue(budget);
    const user = userEvent.setup();

    renderBudgetPage();

    await screen.findByText("No budget set.");

    await user.type(screen.getByLabelText("Monthly housing budget (€)"), "1500");
    await user.click(screen.getByRole("button", { name: "Save budget" }));

    expect(saveBudget).toHaveBeenCalledWith(session, 1500);
    expect(
      await screen.findByText("Current budget: €1500.00 / month"),
    ).toBeInTheDocument();
  });

  it("removes the current budget", async () => {
    vi.mocked(fetchBudget).mockResolvedValue(budget);
    vi.mocked(removeBudget).mockResolvedValue();
    const user = userEvent.setup();

    renderBudgetPage();

    await screen.findByText("Current budget: €1500.00 / month");

    await user.click(screen.getByRole("button", { name: "Remove budget" }));

    expect(removeBudget).toHaveBeenCalledWith(session);
    expect(await screen.findByText("No budget set.")).toBeInTheDocument();
  });
});
