import { afterEach, describe, expect, it, vi } from "vitest";
import type { AuthSession } from "../lib/auth";
import {
  deletePrivateConversation,
  getConversation,
  listConversations,
  listMessages,
  markConversationRead,
  MESSAGE_READ_EVENT,
  MessagingError,
  recipientName,
  sendMessage,
  startConversation,
  unreadMessageCount,
  type Conversation,
  type PrivateMessage,
} from "./messagingService";

const session: AuthSession = {
  user: {
    id: "u1",
    name: "Tenant",
    email: "tenant@example.com",
    created_at: "2026-01-01",
  },
  access_token: "test-token",
  token_type: "Bearer",
  expires_at: "2099-01-01",
};

const sampleConversation: Conversation = {
  id: "c1",
  recipient: { id: "u2", name: "Landlord" },
  listing_id: "h1",
  listing_name: "Kaleva Apartment",
  last_message: "Hello!",
  updated_at: "2026-12-01T10:00:00Z",
  unread_count: 1,
};

const sampleMessage: PrivateMessage = {
  id: "m1",
  conversation_id: "c1",
  sender_id: "u1",
  content: "Is this available?",
  created_at: "2026-12-01T10:01:00Z",
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: status === 204 ? undefined : { "Content-Type": "application/json" },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("messagingService", () => {
  it("sends listing-only inquiry body { listing_id }", async () => {
    const fetchMock = vi.fn(async () => jsonResponse(sampleConversation, 201));
    vi.stubGlobal("fetch", fetchMock);

    const result = await startConversation(session, { listing_id: "h1" });
    expect(result).toEqual(sampleConversation);

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/messages/conversations");
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({ listing_id: "h1" });
  });

  it("supports direct recipient and legacy recipient+listing request shapes", async () => {
    const fetchMock = vi.fn(async () => jsonResponse(sampleConversation, 200));
    vi.stubGlobal("fetch", fetchMock);

    await startConversation(session, { recipient_id: "u2" });
    await startConversation(session, { recipient_email: "landlord@example.com" });
    await startConversation(session, { recipient_id: "u2", listing_id: "h1" });
    await startConversation(session, {
      recipient_email: "landlord@example.com",
      listing_id: "h1",
    });

    const bodies = fetchMock.mock.calls.map((call) =>
      JSON.parse(String((call as unknown as [string, RequestInit])[1].body)),
    );
    expect(bodies).toEqual([
      { recipient_id: "u2" },
      { recipient_email: "landlord@example.com" },
      { recipient_id: "u2", listing_id: "h1" },
      { recipient_email: "landlord@example.com", listing_id: "h1" },
    ]);
  });

  it("handles conversations, messages, read, hide, recipientName, and unread count", async () => {
    const readListener = vi.fn();
    window.addEventListener(MESSAGE_READ_EVENT, readListener);

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "/api/messages/conversations?page=2&page_size=30") {
        return jsonResponse({
          items: [sampleConversation],
          total: 1,
          page: 2,
          page_size: 30,
        });
      }
      if (url === "/api/messages/conversations/c1" && init?.method === "DELETE") {
        return jsonResponse(null, 204);
      }
      if (url === "/api/messages/conversations/c1") {
        return jsonResponse(sampleConversation);
      }
      if (url === "/api/messages/conversations/c1/messages?before=m0") {
        return jsonResponse({ items: [sampleMessage], has_more: true });
      }
      if (url === "/api/messages/conversations/c1/messages" && init?.method === "POST") {
        return jsonResponse(sampleMessage, 201);
      }
      if (url === "/api/messages/conversations/c1/read" && init?.method === "POST") {
        return jsonResponse(null, 204);
      }
      if (url === "/api/messages/unread-count") {
        return jsonResponse({ count: 4 });
      }
      if (url === "/api/users/u2") {
        return jsonResponse({ id: "u2", name: "Landlord" });
      }
      throw new Error(`Unexpected request: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const page = await listConversations(session, 2);
    expect(page.items).toEqual([sampleConversation]);

    const conv = await getConversation(session, "c1");
    expect(conv.id).toBe("c1");

    const messages = await listMessages(session, "c1", "m0");
    expect(messages).toEqual({ items: [sampleMessage], has_more: true });

    const sent = await sendMessage(session, "c1", "Is this available?", "client-1");
    expect(sent).toEqual(sampleMessage);

    await markConversationRead(session, "c1", "m1");
    expect(readListener).toHaveBeenCalledTimes(1);

    await deletePrivateConversation(session, "c1");
    expect(readListener).toHaveBeenCalledTimes(2);

    const count = await unreadMessageCount(session);
    expect(count).toBe(4);

    const name = await recipientName(session, "u2");
    expect(name).toBe("Landlord");

    window.removeEventListener(MESSAGE_READ_EVENT, readListener);
  });

  it("preserves HTTP status and backend error code on thrown errors", async () => {
    const cases = [
      {
        status: 400,
        body: { error: "Choose another user to message.", code: "self_inquiry" },
      },
      {
        status: 400,
        body: {
          error: "This recipient does not manage the listing.",
          code: "recipient_mismatch",
        },
      },
      {
        status: 409,
        body: { error: "This listing has no owner.", code: "listing_owner_missing" },
      },
      {
        status: 404,
        body: { error: "Listing was not found.", code: "listing_not_found" },
      },
    ];

    for (const testCase of cases) {
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => jsonResponse(testCase.body, testCase.status)),
      );

      let caught: unknown;
      try {
        await startConversation(session, { listing_id: "h1" });
      } catch (err) {
        caught = err;
      }

      expect(caught).toBeInstanceOf(Error);
      expect(caught).toBeInstanceOf(MessagingError);
      expect((caught as MessagingError).message).toBe(testCase.body.error);
      expect((caught as MessagingError).status).toBe(testCase.status);
      expect((caught as MessagingError).code).toBe(testCase.body.code);
    }
  });
});
