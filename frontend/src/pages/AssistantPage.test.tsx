import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthContext, type AuthContextValue } from "../auth/AuthContext";
import type { AuthSession } from "../lib/auth";
import * as api from "../services/assistantService";
import AssistantPage from "./AssistantPage";
vi.mock("../services/assistantService");
const session: AuthSession = { user: { id: "u1", name: "Tenant", email: "tenant@example.com", created_at: "2026-01-01" }, access_token: "token", token_type: "Bearer", expires_at: "2027-01-01" };
const conversation = { id: "c1", title: "Affordable homes", created_at: "2026-11-30", updated_at: "2026-11-30" };
const answer: api.AssistantMessage = { id: "m1", role: "assistant", content: "Housing total includes rent, utilities and internet.", cited_sources: [], status: "complete", created_at: "2026-11-30" };
function setup(signedIn = true) {
  return render(<AuthContext.Provider value={{ session: signedIn ? session : null, user: signedIn ? session.user : null, logout: vi.fn() } as unknown as AuthContextValue}><MemoryRouter><AssistantPage /></MemoryRouter></AuthContext.Provider>);
}
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(api.deleteAssistantConversation).mockResolvedValue();
  vi.mocked(api.assistantAvailable).mockResolvedValue(true);
  vi.mocked(api.assistantConversations).mockResolvedValue({ items: [conversation], total: 1, page: 1, page_size: 20 });
  vi.mocked(api.assistantHistory).mockResolvedValue({ ...conversation, messages: [answer] });
});
describe("AI assistant page", () => {
  it("requires sign in without requesting private history", () => {
    setup(false); expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login"); expect(api.assistantConversations).not.toHaveBeenCalled();
  });
  it("disables sending when the backend is unavailable", async () => {
    vi.mocked(api.assistantAvailable).mockResolvedValue(false); setup();
    expect(await screen.findByText(/AI chat is unavailable/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send question" })).toBeDisabled();
  });
  it("opens saved conversations", async () => {
    const user = userEvent.setup(); setup(); await user.click(await screen.findByRole("button", { name: conversation.title }));
    expect(await screen.findByText(answer.content)).toBeInTheDocument();
    expect(api.assistantHistory).toHaveBeenCalledWith(session, "c1", expect.any(AbortSignal));
  });
  it("streams a reply then restores saved history", async () => {
    vi.mocked(api.streamAssistant).mockImplementation(async (_session, _body, emit) => { emit({ type: "conversation", conversation_id: "c1", title: conversation.title }); emit({ type: "delta", text: answer.content }); emit({ type: "done", message_id: "m1" }); });
    const user = userEvent.setup(); setup(); await screen.findByRole("button", { name: conversation.title });
    await user.type(screen.getByLabelText("Your question"), "Explain housing costs"); await user.click(screen.getByRole("button", { name: "Send question" }));
    expect(await screen.findByText(answer.content)).toBeInTheDocument();
    expect(api.streamAssistant).toHaveBeenCalledWith(session, { message: "Explain housing costs" }, expect.any(Function), expect.any(AbortSignal));
    await waitFor(() => expect(api.assistantHistory).toHaveBeenCalled());
    expect(screen.getByLabelText("Your question")).toHaveFocus();
  });
  it("uses the retry API without repeating the saved question", async () => {
    vi.mocked(api.assistantHistory).mockResolvedValue({ ...conversation, messages: [{ ...answer, status: "failed" }] });
    const user = userEvent.setup(); setup(); await user.click(await screen.findByRole("button", { name: conversation.title })); await user.click(await screen.findByRole("button", { name: "Retry reply" }));
    expect(api.streamAssistant).toHaveBeenCalledWith(session, { conversation_id: "c1", retry: true }, expect.any(Function), expect.any(AbortSignal));
  });
  it("stops the stream when requested", async () => {
    vi.mocked(api.streamAssistant).mockImplementation(async (_session, _body, _emit, signal) => new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")))));
    const user = userEvent.setup(); setup(); await screen.findByRole("button", { name: conversation.title }); await user.type(screen.getByLabelText("Your question"), "Hello"); await user.click(screen.getByRole("button", { name: "Send question" })); await user.click(await screen.findByRole("button", { name: "Stop reply" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Reply stopped");
  });
  it("ignores raw HTML and rejects unsafe source links", async () => {
    vi.mocked(api.assistantHistory).mockResolvedValue({ ...conversation, messages: [{ ...answer, content: '<img src=x onerror="alert(1)">', cited_sources: [{ n: 1, kind: "knowledge", id: "k1", title: "Unsafe link", url: "javascript:alert(1)" }] }] });
    const user = userEvent.setup(); setup(); await user.click(await screen.findByRole("button", { name: conversation.title }));
    await screen.findByRole("heading", { name: conversation.title }); expect(screen.queryByText('<img src=x onerror="alert(1)">')).not.toBeInTheDocument(); expect(screen.queryByRole("img")).not.toBeInTheDocument(); expect(screen.queryByRole("link", { name: /Unsafe link/ })).not.toBeInTheDocument();
  });
});


describe("AI Markdown replies", () => {
  it("renders bold text, lists, tables and code in saved answers", async () => {
    vi.mocked(api.assistantHistory).mockResolvedValue({ ...conversation, messages: [{ ...answer, content: '## Homes\n\n- **Studio** near transport\n- Apartment\n\n| Home | Cost |\n| --- | --- |\n| Studio | €585 |\n\n`rent + utilities + internet`' }] });
    const user = userEvent.setup(); setup(); await user.click(await screen.findByRole("button", { name: conversation.title }));
    expect(await screen.findByRole("heading", { name: "Homes" })).toBeInTheDocument();
    expect(screen.getByText("Studio", { selector: "strong" })).toBeInTheDocument();
    expect(screen.getAllByRole("listitem").some(item => item.textContent?.includes("near transport"))).toBe(true);
    expect(screen.getByRole("table")).toHaveTextContent("€585");
    expect(screen.getByText("rent + utilities + internet", { selector: "code" })).toBeInTheDocument();
  });
  it("blocks unsafe Markdown links and remote images", async () => {
    vi.mocked(api.assistantHistory).mockResolvedValue({ ...conversation, messages: [{ ...answer, content: '[Bad](javascript:alert%281%29) [Remote](//example.com) ![Tracker](https://example.com/image.png) [Listing details](/listings/h1) [Docs](https://example.com/docs)' }] });
    const user = userEvent.setup(); setup(); await user.click(await screen.findByRole("button", { name: conversation.title }));
    expect(await screen.findByRole("link", { name: "Listing details" })).toHaveAttribute("href", "/listings/h1");
    expect(screen.getByRole("link", { name: "Docs" })).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.queryByRole("link", { name: "Bad" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Remote" })).not.toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });
  it("formats Markdown arriving in streamed chunks", async () => {
    vi.mocked(api.streamAssistant).mockImplementation(async (_session, _body, emit) => { emit({ type: "conversation", conversation_id: "c1", title: conversation.title }); emit({ type: "delta", text: '- **Stu' }); emit({ type: "delta", text: 'dio**: €585' }); emit({ type: "done", message_id: "m1" }); });
    vi.mocked(api.assistantHistory).mockResolvedValue({ ...conversation, messages: [{ ...answer, content: '- **Studio**: €585' }] });
    const user = userEvent.setup(); setup(); await screen.findByRole("button", { name: conversation.title }); await user.type(screen.getByLabelText("Your question"), "Find a home"); await user.click(screen.getByRole("button", { name: "Send question" }));
    expect(await screen.findByText("Studio", { selector: "strong" })).toBeInTheDocument();
  });
});


it("sends AI questions with Enter and inserts a new line with Cmd+Enter", async () => {
  const user = userEvent.setup(); setup(); await screen.findByRole("button", { name: conversation.title });
  const input = screen.getByLabelText("Your question");
  await user.type(input, "Hello"); await user.keyboard("{Meta>}{Enter}{/Meta}");
  expect(input).toHaveValue("Hello\n"); expect(api.streamAssistant).not.toHaveBeenCalled();
  await user.type(input, "Find homes"); await user.keyboard("{Enter}");
  await waitFor(() => expect(api.streamAssistant).toHaveBeenCalledWith(session, { message: "Hello\nFind homes" }, expect.any(Function), expect.any(AbortSignal)));
});


it("confirms permanent AI deletion and resets the chat after success", async () => {
  const user = userEvent.setup(); setup(); await user.click(await screen.findByRole("button", { name: conversation.title }));
  await user.click(await screen.findByRole("button", { name: "Delete conversation" }));
  let dialog = screen.getByRole("dialog"); expect(dialog).toHaveTextContent("permanently deletes");
  expect(api.deleteAssistantConversation).not.toHaveBeenCalled();
  await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
  await user.click(screen.getByRole("button", { name: "Delete conversation" }));
  dialog = screen.getByRole("dialog"); await user.click(within(dialog).getByRole("button", { name: "Delete conversation" }));
  await waitFor(() => expect(api.deleteAssistantConversation).toHaveBeenCalledWith(session, "c1"));
  expect(await screen.findByRole("heading", { name: "New conversation" })).toBeInTheDocument();
  expect(screen.queryByText(answer.content)).not.toBeInTheDocument();
});
it("shows AI deletion errors without clearing the conversation", async () => {
  vi.mocked(api.deleteAssistantConversation).mockRejectedValueOnce(new Error("Try again later"));
  const user = userEvent.setup(); setup(); await user.click(await screen.findByRole("button", { name: conversation.title }));
  await user.click(await screen.findByRole("button", { name: "Delete conversation" }));
  const dialog = screen.getByRole("dialog"); await user.click(within(dialog).getByRole("button", { name: "Delete conversation" }));
  expect(await within(dialog).findByRole("alert")).toHaveTextContent("Try again later");
  expect(screen.getByText(answer.content)).toBeInTheDocument();
});
