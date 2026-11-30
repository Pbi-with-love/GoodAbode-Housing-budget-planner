import type { AuthSession } from "../lib/auth";
import { readErrorMessage } from "../lib/housing";
import { authenticatedFetch } from "./authService";

export type AssistantSource = { n: number; kind: "listing" | "knowledge" | "place"; id: string; title: string; url: string | null };
export type AssistantMessage = { id: string; role: "user" | "assistant"; content: string; cited_sources: AssistantSource[]; status: "complete" | "streaming" | "stopped" | "failed"; created_at: string };
export type AssistantConversation = { id: string; title: string; created_at: string; updated_at: string };
export type AssistantHistory = AssistantConversation & { messages: AssistantMessage[] };
export type AssistantPage = { items: AssistantConversation[]; total: number; page: number; page_size: number };
export type AssistantEvent =
  | { type: "conversation"; conversation_id: string; title: string }
  | { type: "delta"; text: string }
  | { type: "status"; text: string }
  | { type: "sources"; sources: AssistantSource[] }
  | { type: "done"; message_id: string }
  | { type: "error"; message: string };
const API = "/api/assistant";
const record = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
function conversation(v: unknown): v is AssistantConversation {
  return record(v) && typeof v.id === "string" && typeof v.title === "string" && typeof v.created_at === "string" && typeof v.updated_at === "string";
}
function source(v: unknown): v is AssistantSource {
  return record(v) && typeof v.n === "number" && ["listing", "knowledge", "place"].includes(String(v.kind)) && typeof v.id === "string" && typeof v.title === "string" && (v.url === null || typeof v.url === "string");
}
function message(v: unknown): v is AssistantMessage {
  return record(v) && typeof v.id === "string" && ["user", "assistant"].includes(String(v.role)) && typeof v.content === "string" && typeof v.created_at === "string" && ["complete", "streaming", "stopped", "failed"].includes(String(v.status)) && Array.isArray(v.cited_sources) && v.cited_sources.every(source);
}
async function payload(response: Response): Promise<unknown> {
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new Error(readErrorMessage(data));
  return data;
}
export async function assistantAvailable(signal?: AbortSignal): Promise<boolean> {
  const data = await payload(await fetch(`${API}/status`, { signal }));
  if (!record(data) || typeof data.chat !== "boolean") throw new Error("Could not check AI availability.");
  return data.chat;
}
export async function assistantConversations(session: AuthSession, page = 1, signal?: AbortSignal): Promise<AssistantPage> {
  const data = await payload(await authenticatedFetch(session, `${API}/conversations?page=${page}&page_size=20`, { signal }));
  if (!record(data) || !Array.isArray(data.items) || !data.items.every(conversation) || typeof data.total !== "number" || typeof data.page !== "number" || typeof data.page_size !== "number") throw new Error("Could not read AI conversations.");
  return data as AssistantPage;
}
export async function assistantHistory(session: AuthSession, id: string, signal?: AbortSignal): Promise<AssistantHistory> {
  const data = await payload(await authenticatedFetch(session, `${API}/conversations/${encodeURIComponent(id)}`, { signal }));
  if (!record(data) || !Array.isArray(data.messages) || !data.messages.every(message) || !conversation(data)) throw new Error("Could not read AI conversation.");
  return data as AssistantHistory;
}
function readEvent(type: string, data: unknown): AssistantEvent | null {
  if (!record(data)) throw new Error("Invalid AI response.");
  if (type === "conversation" && typeof data.conversation_id === "string" && typeof data.title === "string") return { type, conversation_id: data.conversation_id, title: data.title };
  if ((type === "delta" || type === "status") && typeof data.text === "string") return { type, text: data.text };
  if (type === "sources" && Array.isArray(data.sources) && data.sources.every(source)) return { type, sources: data.sources };
  if (type === "done" && typeof data.message_id === "string") return { type, message_id: data.message_id };
  if (type === "error" && typeof data.message === "string") return { type, message: data.message };
  if (["conversation", "delta", "status", "sources", "done", "error"].includes(type)) throw new Error("Invalid AI response.");
  return null;
}
export async function streamAssistant(session: AuthSession, body: { conversation_id?: string; message?: string; retry?: true }, onEvent: (event: AssistantEvent) => void, signal: AbortSignal): Promise<void> {
  const response = await authenticatedFetch(session, `${API}/chat`, { method: "POST", headers: { "Content-Type": "application/json", Accept: "text/event-stream" }, body: JSON.stringify(body), signal });
  if (!response.ok) { await payload(response); return; }
  if (!response.body || !response.headers.get("content-type")?.includes("text/event-stream")) throw new Error("The server did not start an AI reply.");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let terminal = false;
  let conversationSeen = false;
  function consume() {
    let boundary: number;
    while ((boundary = buffer.indexOf("\n\n")) !== -1) {
      const block = buffer.slice(0, boundary); buffer = buffer.slice(boundary + 2);
      let type = "message"; const lines: string[] = [];
      for (const line of block.split("\n")) {
        if (line.startsWith("event:")) type = line.slice(6).trim();
        if (line.startsWith("data:")) lines.push(line.slice(5).trimStart());
      }
      if (!lines.length || terminal) continue;
      const event = readEvent(type, JSON.parse(lines.join("\n")));
      if (event) {
        if (event.type === "conversation") conversationSeen = true;
        if (event.type === "done" && !conversationSeen) throw new Error("AI conversation was not confirmed.");
        onEvent(event);
        if (event.type === "done" || event.type === "error") terminal = true;
      }
    }
  }
  try {
    while (!terminal) {
      const chunk = await reader.read();
      buffer += decoder.decode(chunk.value, { stream: !chunk.done });
      buffer = buffer.replace(/\r\n/g, "\n");
      consume();
      if (chunk.done) break;
    }
    if (!terminal) throw new Error("The AI connection was interrupted. Open this conversation again to check its saved history before retrying.");
  } finally { await reader.cancel().catch(() => undefined); reader.releaseLock(); }
}

export async function deleteAssistantConversation(session: AuthSession, id: string): Promise<void> {
  const response = await authenticatedFetch(session, `${API}/conversations/${encodeURIComponent(id)}`, { method: "DELETE" });
  if (!response.ok) await payload(response);
}
