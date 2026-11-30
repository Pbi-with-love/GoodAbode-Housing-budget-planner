import { listHousingOptions } from "../services/housingService";
import type { HousingOption } from "../lib/housing";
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
import BudgetSettings from "../components/BudgetSettings";

vi.mock("../services/housingService", () => ({ listHousingOptions: vi.fn(() => Promise.resolve([])) }));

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
        <BudgetSettings />
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe("BudgetSettings", () => {
  beforeEach(() => {
    vi.mocked(listHousingOptions).mockResolvedValue([]);
    vi.mocked(readStoredSession).mockReturnValue(session);
    vi.mocked(fetchBudget).mockReset();
    vi.mocked(saveBudget).mockReset();
    vi.mocked(removeBudget).mockReset();
  });

  it("shows the sign-in prompt when logged out", () => {
    vi.mocked(readStoredSession).mockReturnValue(null);

    renderBudgetPage();

    expect(
      screen.getByText("Sign in to manage your housing budget."),
    ).toBeInTheDocument();
  });

  it("loads and displays the current budget", async () => {
    vi.mocked(fetchBudget).mockResolvedValue(budget);

    renderBudgetPage();

    expect(
      await screen.findByText("Saved budget: €1500.00 / month"),
    ).toBeInTheDocument();
  });

  it("saves a monthly budget", async () => {
    vi.mocked(fetchBudget).mockResolvedValue(null);
    vi.mocked(saveBudget).mockResolvedValue(budget);
    const user = userEvent.setup();

    renderBudgetPage();

    await screen.findByText("No active housing budget.");

    await user.type(screen.getByLabelText("Monthly amount (€)"), "1500");
    await user.click(screen.getByRole("button", { name: "Save housing budget" }));

    expect(saveBudget).toHaveBeenCalledWith(session, 1500);
    expect(
      await screen.findByText("Saved budget: €1500.00 / month"),
    ).toBeInTheDocument();
  });

  it("removes the current budget", async () => {
    vi.mocked(fetchBudget).mockResolvedValue(budget);
    vi.mocked(removeBudget).mockResolvedValue();
    const user = userEvent.setup();

    renderBudgetPage();

    await screen.findByText("Saved budget: €1500.00 / month");

    await user.click(screen.getByRole("button", { name: "Remove budget" }));

    expect(removeBudget).toHaveBeenCalledWith(session);
    expect(await screen.findByText("No active housing budget.")).toBeInTheDocument();
  });
});


it("keeps the saved budget when zero is entered and explains what happened", async () => {
  vi.mocked(readStoredSession).mockReturnValue(session);
  vi.mocked(fetchBudget).mockResolvedValue(budget);
  vi.mocked(saveBudget).mockReset();
  renderBudgetPage();
  const input = await screen.findByLabelText("Monthly amount (€)");
  const user = userEvent.setup();
  await user.clear(input); await user.type(input, "0");
  await user.click(screen.getByRole("button", { name: "Save housing budget" }));
  expect(screen.getByRole("alert")).toHaveTextContent("Your saved budget of €1500.00 has not changed.");
  expect(saveBudget).not.toHaveBeenCalled();
  expect(screen.getByText("Saved budget: €1500.00 / month")).toBeInTheDocument();
});
it("explains a legacy zero budget and lets the user remove it", async () => {
  vi.mocked(readStoredSession).mockReturnValue(session);
  vi.mocked(fetchBudget).mockResolvedValue({ ...budget, amount: 0 });
  vi.mocked(removeBudget).mockResolvedValue();
  renderBudgetPage();
  await screen.findByText(/Your previous €0 budget is inactive/);
  expect(screen.getByLabelText("Monthly amount (€)")).toHaveValue(null);
  await userEvent.click(screen.getByRole("button", { name: "Remove budget" }));
  expect(await screen.findByRole("status")).toHaveTextContent("You can still browse");
});


it("counts current homes using the card total, including an exact budget match", async () => {
  vi.mocked(readStoredSession).mockReturnValue(session);
  vi.mocked(fetchBudget).mockResolvedValue({ ...budget, amount: 800 });
  vi.mocked(listHousingOptions).mockResolvedValue([585, 780, 800, 801, 955, 1485].map(total => ({ total }) as HousingOption));
  renderBudgetPage();
  expect(await screen.findByText("3 of 6 homes fit your budget.")).toBeInTheDocument();
});
it("updates the count after saving and distinguishes no matches", async () => {
  vi.mocked(readStoredSession).mockReturnValue(session);
  vi.mocked(fetchBudget).mockResolvedValue({ ...budget, amount: 400 });
  vi.mocked(saveBudget).mockResolvedValue({ ...budget, amount: 800 });
  vi.mocked(listHousingOptions).mockResolvedValue([{ total: 780 }] as HousingOption[]);
  const user = userEvent.setup(); renderBudgetPage();
  expect(await screen.findByText("0 of 1 homes fit your budget.")).toBeInTheDocument();
  const input = screen.getByLabelText("Monthly amount (€)"); await user.clear(input); await user.type(input, "800");
  await user.click(screen.getByRole("button", { name: "Save housing budget" }));
  expect(await screen.findByText("1 of 1 homes fit your budget.")).toBeInTheDocument();
});
it("does not claim zero homes fit when loading fails", async () => {
  vi.mocked(readStoredSession).mockReturnValue(session); vi.mocked(fetchBudget).mockResolvedValue(budget);
  vi.mocked(listHousingOptions).mockRejectedValueOnce(new Error("Offline")); renderBudgetPage();
  expect(await screen.findByText(/Could not check current homes/)).toBeInTheDocument();
  expect(screen.queryByText(/0 of 0/)).not.toBeInTheDocument();
});
