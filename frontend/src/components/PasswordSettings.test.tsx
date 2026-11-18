import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import PasswordSettings from "./PasswordSettings";
import { AuthContext, type AuthContextValue } from "../auth/AuthContext";
import { changeAccountPassword } from "../services/authService";
vi.mock("../services/authService", () => ({ changeAccountPassword: vi.fn() }));
const session = { user: { id: "u1" }, access_token: "token", token_type: "Bearer" };
function setup() { render(<AuthContext.Provider value={{ session } as AuthContextValue}><PasswordSettings /></AuthContext.Provider>); }
beforeEach(() => { vi.mocked(changeAccountPassword).mockReset(); });
async function fill(confirm = "new-password") {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText("Current password"), "old-password");
  await user.type(screen.getByLabelText("New password"), "new-password");
  await user.type(screen.getByLabelText("Confirm new password"), confirm);
  await user.click(screen.getByRole("button", { name: "Change password" }));
}
it("checks confirmation before submitting", async () => {
  setup(); await fill("wrong-password");
  expect(screen.getByRole("alert")).toHaveTextContent("New passwords do not match");
  expect(changeAccountPassword).not.toHaveBeenCalled();
});
it("saves and clears all password fields", async () => {
  vi.mocked(changeAccountPassword).mockResolvedValue(); setup(); await fill();
  expect(await screen.findByRole("status")).toHaveTextContent("Password changed");
  expect(changeAccountPassword).toHaveBeenCalledWith(session, "old-password", "new-password");
  expect(screen.getByLabelText("Current password")).toHaveValue("");
  expect(screen.getByLabelText("New password")).toHaveValue("");
});
it("shows an incorrect current password error", async () => {
  vi.mocked(changeAccountPassword).mockRejectedValue(new Error("Current password is incorrect.")); setup(); await fill();
  expect(await screen.findByRole("alert")).toHaveTextContent("Current password is incorrect.");
});
