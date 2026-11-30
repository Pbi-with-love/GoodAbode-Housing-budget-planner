import { afterEach, describe, expect, it, vi } from "vitest";
import type { AuthSession } from "../lib/auth";
import { assistantAvailable, streamAssistant, type AssistantEvent } from "./assistantService";
const session = { access_token: "test-token", token_type: "Bearer" } as AuthSession;
afterEach(() => vi.unstubAllGlobals());
function response(text: string, split = 1) {
  const bytes = new TextEncoder().encode(text);
  return new Response(new ReadableStream({ start(controller) { for (let i = 0; i < bytes.length; i += split) controller.enqueue(bytes.slice(i, i + split)); controller.close(); } }), { headers: { "Content-Type": "text/event-stream" } });
}
const start = 'event: conversation\ndata: {"conversation_id":"c1","title":"Homes"}\n\n';
describe("AI streaming API", () => {
  it("parses split UTF-8, comments and CRLF frames with authenticated POST", async () => {
    const fetcher = vi.fn().mockResolvedValue(response((start + ': ping\n\nevent: status\ndata: {"text":"Searching…"}\n\nevent: delta\ndata: {"text":"€800 home"}\n\nevent: sources\ndata: {"sources":[]}\n\nevent: done\ndata: {"message_id":"m1"}\n\n').replace(/\n/g, '\r\n')));
    vi.stubGlobal("fetch", fetcher);
    const events: AssistantEvent[] = [];
    await streamAssistant(session, { message: "Find a home" }, event => events.push(event), new AbortController().signal);
    expect(events.map(event => event.type)).toEqual(["conversation", "status", "delta", "sources", "done"]);
    expect(events[2]).toEqual({ type: "delta", text: "€800 home" });
    const init = fetcher.mock.calls[0][1] as RequestInit;
    expect(new Headers(init.headers).get("Authorization")).toBe("Bearer test-token");
    expect(JSON.parse(String(init.body))).toEqual({ message: "Find a home" });
  });
  it("reports a premature disconnect rather than claiming success", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response(start + 'event: delta\ndata: {"text":"Partial"}\n\n')));
    await expect(streamAssistant(session, { message: "Hi" }, vi.fn(), new AbortController().signal)).rejects.toThrow("interrupted");
  });
  it("delivers an explicit backend error event", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response(start + 'event: error\ndata: {"message":"Try again."}\n\n')));
    const onEvent = vi.fn(); await streamAssistant(session, { conversation_id: "c1", retry: true }, onEvent, new AbortController().signal);
    expect(onEvent).toHaveBeenLastCalledWith({ type: "error", message: "Try again." });
  });
  it("preserves a safe API error before streaming begins", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: "The assistant is not available right now." }), { status: 503 })));
    await expect(streamAssistant(session, { message: "Hi" }, vi.fn(), new AbortController().signal)).rejects.toThrow("not available");
  });
  it("rejects malformed source payloads", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response(start + 'event: sources\ndata: {"sources":[{"url":"javascript:bad"}]}\n\n')));
    await expect(streamAssistant(session, { message: "Hi" }, vi.fn(), new AbortController().signal)).rejects.toThrow("Invalid AI response");
  });
  it("checks the actual enabled flag", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response('{"chat":false}')));
    expect(await assistantAvailable()).toBe(false);
  });
});
