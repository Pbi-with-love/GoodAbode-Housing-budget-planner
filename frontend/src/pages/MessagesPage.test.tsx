import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthContext, type AuthContextValue } from "../auth/AuthContext";
import type { AuthSession } from "../lib/auth";
import {
  SocialRealtimeContext,
  type SocialChangedEvent,
  type SocialRealtimeClient,
  type SocialResyncReason,
} from "../realtime/SocialRealtimeContext";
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
function setup(
  path = "/messages/c1",
  signedIn = true,
  realtime: SocialRealtimeClient | null = null,
) {
  const auth = { session: signedIn ? session : null, user: signedIn ? session.user : null, logout: vi.fn() } as unknown as AuthContextValue;
  return render(
    <AuthContext.Provider value={auth}>
      <SocialRealtimeContext.Provider value={realtime}>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/messages" element={<MessagesPage />} />
            <Route path="/messages/:conversationId" element={<MessagesPage />} />
          </Routes>
        </MemoryRouter>
      </SocialRealtimeContext.Provider>
    </AuthContext.Provider>,
  );
}

function createRealtimeStub() {
  const eventListeners = new Set<(event: SocialChangedEvent) => void>();
  const resyncListeners = new Set<(reason: SocialResyncReason) => void>();
  const client: SocialRealtimeClient = {
    connect: vi.fn(),
    disconnect: vi.fn(),
    subscribe: vi.fn(async () => true),
    unsubscribe: vi.fn(async () => {}),
    onEvent: vi.fn((cb) => {
      eventListeners.add(cb);
      return () => eventListeners.delete(cb);
    }),
    onResync: vi.fn((cb) => {
      resyncListeners.add(cb);
      return () => resyncListeners.delete(cb);
    }),
    getStatus: vi.fn(() => "connected" as const),
    onStatusChange: vi.fn(() => () => {}),
  };
  return {
    client,
    emitEvent(event: SocialChangedEvent) {
      for (const cb of [...eventListeners]) cb(event);
    },
    emitResync(reason: SocialResyncReason) {
      for (const cb of [...resyncListeners]) cb(reason);
    },
  };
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

describe("Private Messages realtime & listing-only inquiry", () => {
  it("refetches inbox and active thread on incoming message event and marks latest message read without subscribing", async () => {
    const rt = createRealtimeStub();
    const reply: api.PrivateMessage = {
      id: "m2",
      conversation_id: "c1",
      sender_id: "u2",
      content: "Yes, still available!",
      created_at: "2026-11-30T12:05:00Z",
    };
    const updatedConv: api.Conversation = {
      ...conversation,
      last_message: reply.content,
      updated_at: reply.created_at,
    };

    vi.mocked(api.listMessages)
      .mockResolvedValueOnce({ items: [], has_more: false })
      .mockResolvedValueOnce({ items: [reply], has_more: false });
    vi.mocked(api.listConversations)
      .mockResolvedValueOnce({ items: [conversation], page: 1, page_size: 30, total: 1 })
      .mockResolvedValue({ items: [updatedConv], page: 1, page_size: 30, total: 1 });

    setup("/messages/c1", true, rt.client);
    await screen.findByRole("heading", { name: "Landlord" });
    expect(rt.client.subscribe).not.toHaveBeenCalled();

    act(() => {
      rt.emitEvent({
        v: 1,
        event_id: "e-msg",
        resource: "message",
        action: "created",
        id: "m2",
        conversation_id: "c1",
      });
    });

    const inbox = screen.getByRole("complementary", { name: "Conversations" });
    const history = screen.getByRole("log", { name: "Message history" });
    expect(await within(inbox).findByText("Yes, still available!")).toBeInTheDocument();
    expect(await within(history).findByText("Yes, still available!")).toBeInTheDocument();
    await waitFor(() => expect(api.markConversationRead).toHaveBeenCalledWith(session, "c1", "m2"));
    expect(api.getConversation).toHaveBeenCalledTimes(2);
    expect(rt.client.subscribe).not.toHaveBeenCalled();
  });

  it("refreshes inbox and active thread on conversation update and social.resync", async () => {
    const rt = createRealtimeStub();
    const renamedConv: api.Conversation = {
      ...conversation,
      listing_id: "h1",
      listing_name: "Updated Flat Name",
    };

    vi.mocked(api.getConversation)
      .mockResolvedValueOnce(conversation)
      .mockResolvedValueOnce(renamedConv)
      .mockResolvedValueOnce(renamedConv);

    setup("/messages/c1", true, rt.client);
    await screen.findByRole("heading", { name: "Landlord" });

    act(() => {
      rt.emitEvent({
        v: 1,
        event_id: "e-conv",
        resource: "conversation",
        action: "updated",
        id: "c1",
      });
    });

    expect(await screen.findByText("Updated Flat Name")).toBeInTheDocument();

    const listCallsBefore = vi.mocked(api.listConversations).mock.calls.length;
    const msgCallsBefore = vi.mocked(api.listMessages).mock.calls.length;

    act(() => {
      rt.emitResync("resync");
    });

    await waitFor(() => {
      expect(vi.mocked(api.listConversations).mock.calls.length).toBeGreaterThan(listCallsBefore);
      expect(vi.mocked(api.listMessages).mock.calls.length).toBeGreaterThan(msgCallsBefore);
    });
  });

  it("supports listing-only inquiry (/messages/new?listing=<id>) and surfaces backend error messages", async () => {
    const user = userEvent.setup();
    vi.mocked(api.startConversation)
      .mockRejectedValueOnce(new Error("Choose another user to message."))
      .mockResolvedValueOnce({ ...conversation, listing_id: "h1", listing_name: "Studio" });

    setup("/messages/new?listing=h1");
    expect(screen.getByRole("heading", { name: "Message landlord" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Recipient email")).not.toBeInTheDocument();
    expect(api.recipientName).not.toHaveBeenCalled();

    const input = screen.getByLabelText("Message", { exact: true });
    await user.type(input, "Can I view this flat?");
    await user.click(screen.getByRole("button", { name: "Send message" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Choose another user to message.");
    expect(input).toHaveValue("Can I view this flat?");

    await user.click(screen.getByRole("button", { name: "Send message" }));
    await waitFor(() =>
      expect(api.startConversation).toHaveBeenCalledWith(session, { listing_id: "h1" }),
    );
    await waitFor(() =>
      expect(api.sendMessage).toHaveBeenCalledWith(session, "c1", "Can I view this flat?", expect.any(String)),
    );
  });
});
