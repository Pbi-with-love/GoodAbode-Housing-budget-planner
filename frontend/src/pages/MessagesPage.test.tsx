import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthContext, type AuthContextValue } from "../auth/AuthContext";
import type { AuthSession } from "../lib/auth";
import * as api from "../services/messagingService";
import MessagesPage from "./MessagesPage";
vi.mock("../services/messagingService", () => ({
  deletePrivateConversation: vi.fn(),
  MESSAGE_READ_EVENT: "messages-read", unreadMessageCount: vi.fn(),
  listConversations: vi.fn(), getConversation: vi.fn(), listMessages: vi.fn(), markConversationRead: vi.fn(),
  recipientName: vi.fn(), sendMessage: vi.fn(), startConversation: vi.fn(),
}));
const session: AuthSession = { user: { id: "u1", name: "Tenant", email: "tenant@example.com", created_at: "2026-01-01" }, access_token: "token", token_type: "Bearer", expires_at: "2027-01-01" };
const conversation: api.Conversation = { id: "c1", recipient: { id: "u2", name: "Landlord" }, listing_id: null, listing_name: null, last_message: null, updated_at: "2026-11-30T12:00:00Z", unread_count: 0 };
const message: api.PrivateMessage = { id: "m1", conversation_id: "c1", sender_id: "u1", content: "Is this home available?", created_at: "2026-11-30T12:00:00Z" };
function setup(path = "/messages/c1", signedIn = true) {
  const auth = { session: signedIn ? session : null, user: signedIn ? session.user : null, logout: vi.fn() } as unknown as AuthContextValue;
  return render(<AuthContext.Provider value={auth}><MemoryRouter initialEntries={[path]}><Routes>
    <Route path="/messages" element={<MessagesPage />} /><Route path="/messages/:conversationId" element={<MessagesPage />} />
  </Routes></MemoryRouter></AuthContext.Provider>);
}
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(api.deletePrivateConversation).mockResolvedValue();
  vi.mocked(api.unreadMessageCount).mockResolvedValue(0);
  vi.mocked(api.listConversations).mockResolvedValue({ items: [conversation], page: 1, page_size: 30, total: 1 });
  vi.mocked(api.getConversation).mockResolvedValue(conversation);
  vi.mocked(api.listMessages).mockResolvedValue({ items: [], has_more: false });
  vi.mocked(api.markConversationRead).mockResolvedValue();
  vi.mocked(api.recipientName).mockResolvedValue("Landlord");
  vi.mocked(api.startConversation).mockResolvedValue(conversation);
  vi.mocked(api.sendMessage).mockResolvedValue(message);
});
describe("Private Messages UI", () => {
  it("asks guests to sign in without fetching private data", () => {
    setup("/messages", false);
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login");
    expect(api.listConversations).not.toHaveBeenCalled();
  });
  it("loads and displays a private conversation", async () => {
    vi.mocked(api.listMessages).mockResolvedValue({ items: [{ ...message, sender_id: "u2" }], has_more: false });
    setup();
    expect(await screen.findByText(message.content)).toBeInTheDocument();
    await waitFor(() => expect(api.markConversationRead).toHaveBeenCalledWith(session, "c1", "m1"));
  });
  it("keeps a failed draft and reuses its send ID on retry", async () => {
    vi.mocked(api.sendMessage).mockRejectedValueOnce(new Error("Connection interrupted."));
    const user = userEvent.setup(); setup(); await screen.findByRole("heading", { name: "Landlord" });
    await user.type(screen.getByLabelText("Message", { exact: true }), message.content);
    await user.click(screen.getByRole("button", { name: "Send message" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Your text is kept");
    expect(screen.getByLabelText("Message", { exact: true })).toHaveValue(message.content);
    const clientId = vi.mocked(api.sendMessage).mock.calls[0][3];
    await user.click(screen.getByRole("button", { name: "Send message" }));
    await waitFor(() => expect(screen.getByLabelText("Message", { exact: true })).toHaveValue(""));
    expect(vi.mocked(api.sendMessage).mock.calls[1][3]).toBe(clientId);
  });
  it("starts a direct conversation using a registered email", async () => {
    const user = userEvent.setup(); setup("/messages/new");
    await user.type(screen.getByLabelText("Recipient email"), "friend@example.com");
    await user.type(screen.getByLabelText("Message", { exact: true }), "Hello");
    await user.click(screen.getByRole("button", { name: "Send message" }));
    await waitFor(() => expect(api.startConversation).toHaveBeenCalledWith(session, { recipient_email: "friend@example.com" }));
  });
  it("starts a landlord conversation in listing context", async () => {
    const user = userEvent.setup(); setup("/messages/new?recipient=u2&listing=h1");
    await screen.findByRole("heading", { name: "Message Landlord" });
    expect(screen.queryByLabelText("Recipient email")).not.toBeInTheDocument();
    await user.type(screen.getByLabelText("Message", { exact: true }), "Hello");
    await user.click(screen.getByRole("button", { name: "Send message" }));
    await waitFor(() => expect(api.startConversation).toHaveBeenCalledWith(session, { recipient_id: "u2", listing_id: "h1" }));
  });
  it("renders message content as text, never HTML", async () => {
    vi.mocked(api.listMessages).mockResolvedValue({ items: [{ ...message, content: '<img src=x onerror="alert(1)">' }], has_more: false });
    setup(); expect(await screen.findByText('<img src=x onerror="alert(1)">')).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });
  it("shows a conversation error without enabling sends", async () => {
    vi.mocked(api.getConversation).mockRejectedValue(new Error("Conversation was not found."));
    setup(); expect(await screen.findByRole("alert")).toHaveTextContent("Conversation was not found");
    expect(screen.getByRole("button", { name: "Send message" })).toBeDisabled();
  });
});


it("sends with Enter and inserts a new line with Ctrl+Enter", async () => {
  const user = userEvent.setup(); setup(); await screen.findByRole("heading", { name: "Landlord" });
  const input = screen.getByLabelText("Message", { exact: true });
  await user.type(input, "Hello"); await user.keyboard("{Control>}{Enter}{/Control}");
  expect(input).toHaveValue("Hello\n"); expect(api.sendMessage).not.toHaveBeenCalled();
  await user.type(input, "Is this available?"); await user.keyboard("{Enter}");
  await waitFor(() => expect(api.sendMessage).toHaveBeenCalledWith(session, "c1", "Hello\nIs this available?", expect.any(String)));
  expect(input).toHaveFocus();
});


it("requires confirmation before hiding a private conversation", async () => {
  const user = userEvent.setup(); setup(); await screen.findByRole("heading", { name: "Landlord" });
  await user.click(screen.getByRole("button", { name: "Delete conversation" }));
  let dialog = screen.getByRole("dialog", { name: "Delete conversation?" });
  expect(dialog).toHaveTextContent("other person keeps their history");
  expect(api.deletePrivateConversation).not.toHaveBeenCalled();
  await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Delete conversation" }));
  dialog = screen.getByRole("dialog");
  await user.click(within(dialog).getByRole("button", { name: "Delete conversation" }));
  await waitFor(() => expect(api.deletePrivateConversation).toHaveBeenCalledWith(session, "c1"));
  expect(await screen.findByRole("heading", { name: "Your conversations" })).toBeInTheDocument();
});
it("keeps a failed private deletion visible with a retry option", async () => {
  vi.mocked(api.deletePrivateConversation).mockRejectedValueOnce(new Error("Offline"));
  const user = userEvent.setup(); setup(); await screen.findByRole("heading", { name: "Landlord" });
  await user.click(screen.getByRole("button", { name: "Delete conversation" }));
  const dialog = screen.getByRole("dialog"); await user.click(within(dialog).getByRole("button", { name: "Delete conversation" }));
  expect(await within(dialog).findByRole("alert")).toHaveTextContent("Offline");
  expect(screen.getByRole("heading", { name: "Landlord" })).toBeInTheDocument();
});
