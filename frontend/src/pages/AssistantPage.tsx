import ConversationDeleteDialog from "../components/ConversationDeleteDialog";
import { chatInputKeyDown } from "../lib/chatInput";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import type { AuthSession } from "../lib/auth";
import Navigation from "../components/Navigation";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { deleteAssistantConversation, assistantAvailable, assistantConversations, assistantHistory, streamAssistant, type AssistantMessage, type AssistantPage as ConversationPage, type AssistantSource } from "../services/assistantService";
import "./AssistantPage.css";

const errorText = (error: unknown) => error instanceof Error ? error.message : "Unable to reach the AI assistant.";
function sourceHref(source: AssistantSource): string | null {
  if (source.kind === "listing") return `/listings/${encodeURIComponent(source.id)}`;
  if (source.url?.startsWith("/") && !source.url.startsWith("//") && !/[\\\s]/.test(source.url)) return source.url;
  try { const url = new URL(source.url ?? ""); return ["https:", "http:"].includes(url.protocol) ? url.href : null; } catch { return null; }
}
export default function AssistantPage() {
  const { session } = useAuth();
  return <div className="assistant-page"><Navigation />{session ? <AssistantWorkspace key={session.access_token} session={session} /> : <main className="assistant-main"><h1>AI assistant</h1><p>Sign in to ask about homes, housing costs and using GoodAbode.</p><Link to="/login" state={{ from: "/assistant" }}>Sign in</Link></main>}</div>;
}
function AssistantWorkspace({ session }: { session: AuthSession }) {
  const [available, setAvailable] = useState<boolean | null>(null);
  const [list, setList] = useState<ConversationPage | null>(null);
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [listError, setListError] = useState("");
  const [id, setId] = useState<string>();
  const [title, setTitle] = useState("New conversation");
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [canRetry, setCanRetry] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [check, setCheck] = useState(0);
  const active = useRef<AbortController | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    assistantAvailable(controller.signal).then(value => { if (!controller.signal.aborted) { setAvailable(value); setError(""); } }).catch(err => { if (!controller.signal.aborted) setError(errorText(err)); });
    return () => controller.abort();
  }, [check]);
  useEffect(() => {
    const controller = new AbortController();
    assistantConversations(session, page, controller.signal).then(value => { if (!controller.signal.aborted) { setList(value); setListError(""); } }).catch(err => { if (!controller.signal.aborted) setListError(errorText(err)); });
    return () => controller.abort();
  }, [session, page, refresh]);
  useEffect(() => () => active.current?.abort(), []);
  useEffect(() => { if (busy) bottom.current?.scrollIntoView?.({ block: "nearest" }); }, [messages, busy]);
  async function open(conversationId?: string) {
    active.current?.abort();
    const controller = new AbortController(); active.current = controller;
    setId(conversationId); setMessages([]); setDraft(""); setError(""); setCanRetry(false); setStatus("");
    setTitle(conversationId ? "Conversation" : "New conversation");
    if (!conversationId) { setLoading(false); return; }
    setLoading(true);
    try {
      const history = await assistantHistory(session, conversationId, controller.signal);
      if (controller.signal.aborted) return;
      setTitle(history.title); setMessages(history.messages);
      const last = history.messages.at(-1);
      setCanRetry(Boolean(last && (last.role === "user" || last.status === "failed" || last.status === "stopped")));
    } catch (err) { if (!controller.signal.aborted) setError(errorText(err)); }
    finally { if (!controller.signal.aborted) setLoading(false); }
  }
  async function send(retry = false) {
    if (busy || loading || !available || (!retry && !draft.trim())) return;
    active.current?.abort();
    const controller = new AbortController(); active.current = controller;
    composer.current?.focus();
    const text = draft.trim();
    let conversationId = id;
    let failed = false;
    const replyId = `pending-${Date.now()}`;
    const now = new Date().toISOString();
    setError(""); setBusy(true); setCanRetry(false); setStatus("Thinking…");
    setMessages(current => [...(retry && current.at(-1)?.role === "assistant" ? current.slice(0, -1) : current), ...(!retry ? [{ id: `${replyId}-user`, role: "user" as const, content: text, cited_sources: [], status: "complete" as const, created_at: now }] : []), { id: replyId, role: "assistant", content: "", cited_sources: [], status: "streaming", created_at: now }]);
    if (!retry) setDraft("");
    const updateReply = (change: Partial<AssistantMessage>) => setMessages(current => current.map(item => item.id === replyId ? { ...item, ...change } : item));
    try {
      await streamAssistant(session, { ...(id ? { conversation_id: id } : {}), ...(retry ? { retry: true as const } : { message: text }) }, event => {
        if (controller.signal.aborted) return;
        if (event.type === "conversation") { conversationId = event.conversation_id; setId(conversationId); setTitle(event.title); }
        if (event.type === "delta") setMessages(current => current.map(item => item.id === replyId ? { ...item, content: item.content + event.text } : item));
        if (event.type === "status") setStatus(event.text);
        if (event.type === "sources") updateReply({ cited_sources: event.sources });
        if (event.type === "done") updateReply({ status: "complete" });
        if (event.type === "error") { failed = true; setError(event.message); updateReply({ status: "failed" }); setCanRetry(Boolean(conversationId)); }
      }, controller.signal);
    } catch (err) {
      failed = true;
      if (controller.signal.aborted) { setError("Reply stopped. Reopen this conversation to check its saved history."); updateReply({ status: "stopped" }); }
      else { setError(errorText(err)); updateReply({ status: "failed" }); }
      // A lost response may already be saved: reload before offering a retry.
      if (!conversationId && !retry) setDraft(text);
    } finally {
      if (active.current === controller) {
        setBusy(false); setStatus(""); setRefresh(value => value + 1);
        if (!failed && conversationId) {
          try { const history = await assistantHistory(session, conversationId, controller.signal); if (!controller.signal.aborted && active.current === controller) setMessages(history.messages); } catch { /* The streamed reply remains visible if history refresh fails. */ }
        }
      }
    }
  }
  function submit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); void send(); }
  return <main className="assistant-main">
    <header className="assistant-heading"><div><h1>AI assistant</h1><p>Ask about homes, monthly costs and GoodAbode.</p></div><button type="button" disabled={busy} onClick={() => void open()}>New conversation</button></header>
    {available === false && <div className="assistant-notice" role="status">AI chat is unavailable. Check the backend AI settings, then <button type="button" onClick={() => setCheck(value => value + 1)}>check again</button>.</div>}
    {available === null && !error && <p role="status">Checking AI availability…</p>}
    <div className="assistant-workspace">
      <aside className="assistant-inbox" aria-label="AI conversations"><h2>History</h2>
        {listError && <p role="alert">{listError} <button type="button" onClick={() => setRefresh(value => value + 1)}>Reload history</button></p>}
        {!list && !listError && <p role="status">Loading history…</p>}
        {list?.items.length === 0 && <p>No conversations yet.</p>}
        <ul>{list?.items.map(item => <li key={item.id}><button type="button" disabled={busy} aria-current={item.id === id ? "page" : undefined} onClick={() => void open(item.id)}>{item.title}</button></li>)}</ul>
        {list && list.total > 20 && <div className="assistant-pagination"><button type="button" disabled={busy || page === 1} onClick={() => setPage(value => value - 1)}>Previous</button><span>Page {page}</span><button type="button" disabled={busy || page * 20 >= list.total} onClick={() => setPage(value => value + 1)}>Next</button></div>}
      </aside>
      <section className="assistant-thread" aria-label="AI chat"><header><h2>{title}</h2>{id && <button type="button" disabled={busy || loading} onClick={() => setConfirmDelete(true)}>Delete conversation</button>}<p>AI answers can be mistaken. Check listing details and sources.</p></header>
        {loading && <p role="status">Loading conversation…</p>}
        <div className="assistant-history" role="log" aria-label="AI conversation" aria-live="polite" aria-relevant="additions text">
          {!messages.length && !loading && <div className="assistant-empty"><p>How can I help with your housing search?</p><button disabled={busy || !available} type="button" onClick={() => setDraft("Find homes close to public transport within my budget.")}>Find homes within my budget</button><button disabled={busy || !available} type="button" onClick={() => setDraft("What is included in the monthly housing total?")}>Explain housing costs</button></div>}
          {messages.map(item => <article key={item.id} className={`assistant-message assistant-message--${item.role}`}><strong>{item.role === "user" ? "You" : "AI assistant"}</strong>{item.role === "assistant" && item.content ? <div className="assistant-markdown"><ReactMarkdown remarkPlugins={[remarkGfm]} skipHtml disallowedElements={["img"]} components={{ a: ({ href, children }) => {
              if (!href || href.startsWith("//") || /[\\\s]/.test(href)) return <span>{children}</span>;
              const local = href.startsWith("/") || href.startsWith("#");
              let safe = local;
              if (!local) { try { safe = ["https:", "http:"].includes(new URL(href).protocol); } catch { safe = false; } }
              return safe ? <a href={href} target={local ? undefined : "_blank"} rel="noopener noreferrer">{children}</a> : <span>{children}</span>;
            } }}>{item.content}</ReactMarkdown></div> : <p>{item.content || (item.status === "streaming" ? "Thinking…" : "No reply received.")}</p>}
            {item.cited_sources.length > 0 && <ul aria-label="Sources">{item.cited_sources.map(source => { const href = sourceHref(source); return <li key={source.n}>{href ? <a href={href} target={href.startsWith("/") ? undefined : "_blank"} rel="noopener noreferrer">[{source.n}] {source.title}</a> : <span>[{source.n}] {source.title}</span>}</li>; })}</ul>}
            {item.status === "failed" && <small>Reply failed</small>}{item.status === "stopped" && <small>Reply stopped</small>}
          </article>)}<div ref={bottom} />
        </div>
        {busy && <p className="assistant-status" role="status">{status}</p>}
        {error && <div className="assistant-error" role="alert"><p>{error}</p>{id && !busy && <button type="button" onClick={() => void open(id)}>Reload conversation</button>}{available === null && <button type="button" onClick={() => setCheck(value => value + 1)}>Check again</button>}</div>}
        {canRetry && !busy && <button className="assistant-retry" type="button" disabled={!available} onClick={() => void send(true)}>Retry reply</button>}
        <form className="assistant-composer" onSubmit={submit}><label htmlFor="assistant-question">Your question</label><textarea ref={composer} id="assistant-question" aria-describedby="assistant-shortcuts" onKeyDown={event => chatInputKeyDown(event, setDraft)} rows={3} maxLength={2000} required disabled={loading || !available} value={draft} onChange={event => setDraft(event.target.value)} placeholder="Ask about finding a home…" /><small id="assistant-shortcuts">Enter to send · Ctrl or Cmd + Enter for a new line</small><div><span>{draft.length}/2000</span>{busy ? <button type="button" onClick={() => active.current?.abort()}>Stop reply</button> : <button className="assistant-send" type="submit" disabled={loading || !available || !draft.trim()}>Send question</button>}</div></form>
      </section>
    </div>
    {confirmDelete && id && <ConversationDeleteDialog description="This permanently deletes this AI conversation and all its messages. This cannot be undone." onClose={() => setConfirmDelete(false)} onConfirm={async () => {
      await deleteAssistantConversation(session, id); await open(); setPage(1); setRefresh(value => value + 1);
    }} />}
  </main>;
}
