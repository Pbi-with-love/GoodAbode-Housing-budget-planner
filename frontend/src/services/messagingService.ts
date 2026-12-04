import type { AuthSession } from "../lib/auth";
import { readErrorMessage } from "../lib/housing";
import { authenticatedFetch } from "./authService";

export type Conversation = {
  id: string;
  recipient: { id: string; name: string };
  listing_id: string | null;
  listing_name: string | null;
  last_message: string | null;
  updated_at: string;
  unread_count: number;
};
export type PrivateMessage = { id: string; conversation_id: string; sender_id: string; content: string; created_at: string };
export type ConversationPage = { items: Conversation[]; total: number; page: number; page_size: number };
export type MessagePage = { items: PrivateMessage[]; has_more: boolean };
export type Recipient =
  | { listing_id: string }
  | { recipient_id: string; listing_id?: string }
  | { recipient_email: string; listing_id?: string };

export class MessagingError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "MessagingError";
    this.status = status;
    if (code !== undefined) this.code = code;
  }
}
const API = "/api/messages/conversations";
const record = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const nullableText = (v: unknown) => v === null || typeof v === "string";
function conversation(v: unknown): v is Conversation {
  return record(v) && typeof v.id === "string" && record(v.recipient) && typeof v.recipient.id === "string" && typeof v.recipient.name === "string" && nullableText(v.listing_id) && nullableText(v.listing_name) && nullableText(v.last_message) && typeof v.updated_at === "string" && typeof v.unread_count === "number";
}
function message(v: unknown): v is PrivateMessage {
  return record(v) && ["id", "conversation_id", "sender_id", "content", "created_at"].every(key => typeof v[key] === "string");
}
async function request(session: AuthSession, url: string, init: RequestInit = {}) {
  const response = await authenticatedFetch(session, url, init);
  if (response.status === 204) return null;
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const code = record(body) && typeof body.code === "string" ? body.code : undefined;
    throw new MessagingError(readErrorMessage(body), response.status, code);
  }
  return body;
}
const json = (body: unknown): RequestInit => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
function invalid(): never { throw new Error("The server returned invalid messaging data."); }
export async function listConversations(session: AuthSession, page = 1, signal?: AbortSignal): Promise<ConversationPage> {
  const body = await request(session, `${API}?page=${page}&page_size=30`, { signal });
  if (!record(body) || !Array.isArray(body.items) || !body.items.every(conversation) || typeof body.total !== "number" || typeof body.page !== "number" || typeof body.page_size !== "number") return invalid();
  return body as ConversationPage;
}
export async function getConversation(session: AuthSession, id: string, signal?: AbortSignal): Promise<Conversation> {
  const body = await request(session, `${API}/${encodeURIComponent(id)}`, { signal });
  return conversation(body) ? body : invalid();
}
export async function startConversation(session: AuthSession, recipient: Recipient): Promise<Conversation> {
  const body = await request(session, API, json(recipient));
  return conversation(body) ? body : invalid();
}
export async function listMessages(session: AuthSession, id: string, before?: string, signal?: AbortSignal): Promise<MessagePage> {
  const query = before ? `?before=${encodeURIComponent(before)}` : "";
  const body = await request(session, `${API}/${encodeURIComponent(id)}/messages${query}`, { signal });
  if (!record(body) || !Array.isArray(body.items) || !body.items.every(message) || typeof body.has_more !== "boolean") return invalid();
  return body as MessagePage;
}
export async function sendMessage(session: AuthSession, id: string, content: string, clientId: string): Promise<PrivateMessage> {
  const body = await request(session, `${API}/${encodeURIComponent(id)}/messages`, json({ content, client_id: clientId }));
  return message(body) ? body : invalid();
}
export async function markConversationRead(session: AuthSession, id: string, messageId: string): Promise<void> {
  await request(session, `${API}/${encodeURIComponent(id)}/read`, json({ message_id: messageId }));
  window.dispatchEvent(new Event(MESSAGE_READ_EVENT));
}
export async function recipientName(session: AuthSession, id: string, signal?: AbortSignal): Promise<string> {
  const body = await request(session, `/api/users/${encodeURIComponent(id)}`, { signal });
  if (!record(body) || typeof body.name !== "string") return invalid();
  return body.name;
}

export const MESSAGE_READ_EVENT = "messages-read";
export async function unreadMessageCount(session: AuthSession, signal?: AbortSignal): Promise<number> {
  const body = await request(session, "/api/messages/unread-count", { signal });
  if (!record(body) || typeof body.count !== "number" || !Number.isSafeInteger(body.count) || body.count < 0) return invalid();
  return body.count;
}

export async function deletePrivateConversation(session: AuthSession, id: string): Promise<void> {
  await request(session, `${API}/${encodeURIComponent(id)}`, { method: "DELETE" });
  window.dispatchEvent(new Event(MESSAGE_READ_EVENT));
}
