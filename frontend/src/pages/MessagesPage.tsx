import ConversationDeleteDialog from "../components/ConversationDeleteDialog";
import { chatInputKeyDown } from "../lib/chatInput";
import { messageClientId } from "../lib/messageClientId";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import Navigation from "../components/Navigation";
import type { AuthSession } from "../lib/auth";
import { useSocialLiveSync } from "../realtime/SocialRealtimeContext";
import {
  deletePrivateConversation, getConversation, listConversations, listMessages, markConversationRead,
  recipientName, sendMessage, startConversation,
  type Conversation, type ConversationPage, type PrivateMessage, type Recipient,
} from "../services/messagingService";
import "./MessagesPage.css";


const NON_RETRYABLE_CODES = new Set([
  "self_inquiry",
  "recipient_mismatch",
  "listing_owner_missing",
  "recipient_not_found",
]);

function isNonRetryableError(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  const code = "code" in err && typeof err.code === "string" ? err.code : "";
  const status = "status" in err && typeof err.status === "number" ? err.status : 0;
  return NON_RETRYABLE_CODES.has(code) || status === 403 || status === 404;
}

const errorText = (error: unknown) => error instanceof Error ? error.message : "Messages could not be loaded. Please try again.";
function mergeMessages(current: PrivateMessage[], incoming: PrivateMessage[]) {
  const unique = new Map(current.map(item => [item.id, item]));
  for (const item of incoming) unique.set(item.id, item);
  return [...unique.values()].sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime() || a.id.localeCompare(b.id));
}
function dateLabel(value: string) {
  return new Date(value).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

export default function MessagesPage() {
  const { session } = useAuth();
  const location = useLocation();
  return <div className="messages-page"><Navigation />
    {!session ? <main className="messages-main"><h1>Messages</h1><p>Sign in to contact landlords and other users.</p><Link to="/login" state={{ from: location.pathname + location.search }}>Sign in</Link></main>
      : <MessagesWorkspace key={session.access_token} session={session} />}
  </div>;
}

function MessagesWorkspace({ session }: { session: AuthSession }) {
  const { conversationId } = useParams();
  const [searchParams] = useSearchParams();
  const [inbox, setInbox] = useState<ConversationPage | null>(null);
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const refresh = useCallback(() => setReload(value => value + 1), []);
  const deleted = () => { setPage(1); refresh(); };
  useSocialLiveSync({
    enabled: true,
    targets: [],
    refreshKey: `${page}:${reload}`,
    matchesEvent: event => event.resource === "conversation" || event.resource === "message",
    onRefresh: async (_reason, signal) => {
      try {
        const result = await listConversations(session, page, signal);
        if (!signal.aborted) { setInbox(result); setError(""); }
      } catch (err) {
        if (!signal.aborted) setError(errorText(err));
      }
    },
    pollIntervalMs: 5000,
  });
  const recipient = searchParams.get("recipient") ?? "";
  const listing = searchParams.get("listing") ?? "";
  return <main className="messages-main">
    <header className="messages-heading"><div><h1>Messages</h1><p>Private conversations about finding a home.</p></div><Link className="messages-primary" to="/messages/new">New message</Link></header>
    <div className="messages-workspace">
      <aside className="messages-inbox" aria-label="Conversations">
        <h2>Inbox</h2>
        {error && <div role="alert"><p>{error}</p><button type="button" onClick={refresh}>Try again</button></div>}
        {!inbox && !error && <p role="status">Loading conversations…</p>}
        {inbox?.items.length === 0 && <p>No conversations yet. Start a message or contact a landlord from a listing.</p>}
        <ul>{inbox?.items.map(item => <li key={item.id}><Link className={conversationId === item.id ? "conversation-link conversation-link--active" : "conversation-link"} aria-current={conversationId === item.id ? "page" : undefined} to={`/messages/${item.id}`}>
          <span className="conversation-link__heading"><strong>{item.recipient.name}</strong>{item.unread_count > 0 && <span className="messages-unread">{item.unread_count} unread</span>}</span>
          {item.listing_name && <span>{item.listing_name}</span>}
          <span className="conversation-link__preview">{item.last_message ?? "No messages yet"}</span><time dateTime={item.updated_at}>{dateLabel(item.updated_at)}</time>
        </Link></li>)}</ul>
        {inbox && inbox.total > 30 && <div className="messages-pagination"><button type="button" disabled={page === 1} onClick={() => setPage(value => value - 1)}>Previous</button><span>Page {page}</span><button type="button" disabled={page * 30 >= inbox.total} onClick={() => setPage(value => value + 1)}>Next</button></div>}
      </aside>
      {conversationId ? <ConversationView key={`${conversationId}:${recipient}:${listing}`} session={session} id={conversationId} recipient={recipient} listing={listing} onRead={refresh} onDeleted={deleted} />
        : <section className="messages-thread messages-empty"><h2>Your conversations</h2><p>Choose a conversation or start one using another user’s registered email.</p><Link to="/messages/new">Send a message by email</Link></section>}
    </div>
  </main>;
}

function ConversationView({ session, id, recipient, listing, onRead, onDeleted }: {
  session: AuthSession; id: string; recipient: string; listing: string; onRead: () => void; onDeleted: () => void;
}) {
  const navigate = useNavigate();
  const focusOnArrival = useLocation().state?.focusComposer === true;
  const composer = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (focusOnArrival) composer.current?.focus(); }, [focusOnArrival]);
  const isNew = id === "new";
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [items, setItems] = useState<PrivateMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(!isNew);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState("");
  const [sendError, setSendError] = useState("");
  const [sendErrorRetryable, setSendErrorRetryable] = useState(true);
  const [sending, setSending] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [reload, setReload] = useState(0);
  const operation = useRef<{ clientId: string; conversationId?: string } | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const scrollAfterSend = useRef(false);
  const firstLoadRef = useRef(true);
  const lastReadIdRef = useRef("");
  useEffect(() => {
    if (!isNew || !recipient) return;
    const controller = new AbortController();
    recipientName(session, recipient, controller.signal).then(setName).catch(err => { if (!controller.signal.aborted) setError(errorText(err)); });
    return () => controller.abort();
  }, [isNew, recipient, session]);
  useSocialLiveSync({
    enabled: !isNew,
    targets: [],
    refreshKey: reload,
    matchesEvent: event =>
      (event.resource === "message" && event.conversation_id === id) ||
      (event.resource === "conversation" && event.id === id),
    onRefresh: async (_reason, signal) => {
      try {
        const currentConversation = await getConversation(session, id, signal);
        if (signal.aborted) return;
        setConversation(currentConversation);
        const result = await listMessages(session, id, undefined, signal);
        if (signal.aborted) return;
        setItems(current => {
          if (current.length > 0 && result.items.length > 0) {
            const currentIds = new Set(current.map(item => item.id));
            const overlaps = result.items.some(item => currentIds.has(item.id));
            if (!overlaps) {
              setHasMore(result.has_more);
              return mergeMessages([], result.items);
            }
          }
          return mergeMessages(current, result.items);
        });
        if (firstLoadRef.current) {
          setHasMore(result.has_more);
          scrollAfterSend.current = true;
          firstLoadRef.current = false;
        }
        setError(""); setLoading(false);
        const last = result.items.at(-1);
        if (last && lastReadIdRef.current !== last.id && !document.hidden) {
          await markConversationRead(session, id, last.id);
          if (signal.aborted) return;
          lastReadIdRef.current = last.id;
          onRead();
        }
      } catch (err) {
        if (!signal.aborted) { setError(errorText(err)); setLoading(false); }
      }
    },
    pollIntervalMs: 5000,
  });
  useEffect(() => {
    if (scrollAfterSend.current) { bottom.current?.scrollIntoView?.({ block: "nearest" }); scrollAfterSend.current = false; }
  }, [items]);

  async function older() {
    if (!items[0] || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const result = await listMessages(session, id, items[0].id);
      setItems(current => mergeMessages(current, result.items)); setHasMore(result.has_more); setError("");
    } catch (err) { setError(errorText(err)); }
    finally { setLoadingOlder(false); }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const content = draft.trim();
    if (sending || !content) return;
    composer.current?.focus();
    setSending(true); setSendError("");
    operation.current ??= { clientId: messageClientId(), conversationId: isNew ? undefined : id };
    const pending = operation.current;
    try {
      if (!pending.conversationId) {
        const target: Recipient = recipient
          ? { recipient_id: recipient, ...(listing ? { listing_id: listing } : {}) }
          : listing
            ? { listing_id: listing }
            : { recipient_email: email.trim() };
        const created = await startConversation(session, target);
        pending.conversationId = created.id;
      }
      const sent = await sendMessage(session, pending.conversationId, content, pending.clientId);
      scrollAfterSend.current = true;
      setItems(current => mergeMessages(current, [sent])); setDraft(""); operation.current = null; onRead();
      if (isNew) navigate(`/messages/${pending.conversationId}`, { replace: true, state: { focusComposer: true } });
    } catch (err) {
      const nonRetryable = isNonRetryableError(err);
      setSendErrorRetryable(!nonRetryable);
      setSendError(nonRetryable ? errorText(err) : `Message not confirmed. ${errorText(err)}`);
    }
    finally { setSending(false); }
  }
  return <section className="messages-thread" aria-label="Conversation">
    <header className="messages-thread__heading"><h2>{isNew ? (name ? `Message ${name}` : listing ? "Message landlord" : "New message") : conversation?.recipient.name ?? "Conversation"}</h2>
      {!isNew && conversation && <button type="button" disabled={sending} onClick={() => setConfirmDelete(true)}>Delete conversation</button>}
      {conversation?.listing_name && <p>{conversation.listing_id ? <Link to={`/listings/${conversation.listing_id}`}>{conversation.listing_name}</Link> : conversation.listing_name}</p>}
    </header>
    {error && <div className="messages-feedback" role="alert"><p>{error}</p>{!isNew && <button type="button" onClick={() => setReload(value => value + 1)}>Retry conversation</button>}</div>}
    {loading && <p role="status">Loading messages…</p>}
    <div className="messages-history" role="log" aria-label="Message history" aria-live="polite" aria-relevant="additions">
      {hasMore && <button type="button" disabled={loadingOlder} onClick={() => void older()}>{loadingOlder ? "Loading…" : "Load older messages"}</button>}
      {!loading && items.length === 0 && <p className="messages-thread__hint">{isNew ? "Send a private message to start the conversation." : "No messages yet."}</p>}
      {items.map(item => <article key={item.id} className={item.sender_id === session.user.id ? "private-message private-message--own" : "private-message"}>
        <span className="visually-hidden">{item.sender_id === session.user.id ? "You" : conversation?.recipient.name ?? "Recipient"}: </span>
        <p>{item.content}</p><time dateTime={item.created_at}>{dateLabel(item.created_at)}</time>
      </article>)}
      <div ref={bottom} />
    </div>
    <form className="messages-composer" aria-label="Send a message" onSubmit={event => void submit(event)}>
      {isNew && !recipient && !listing && <div><label htmlFor="recipient-email">Recipient email</label><input id="recipient-email" type="email" autoComplete="off" maxLength={254} required value={email} disabled={sending} onChange={event => { setEmail(event.target.value); operation.current = null; setSendError(""); }} /><p className="messages-thread__hint">Enter the email they use for GoodAbode.</p></div>}
      {isNew && recipient && !name && !error && <p role="status">Loading recipient…</p>}
      <label htmlFor="message-content">Message</label><textarea ref={composer} id="message-content" aria-describedby="message-shortcuts" onKeyDown={event => chatInputKeyDown(event, value => { setDraft(value); operation.current = null; setSendError(""); })} rows={3} maxLength={2000} required value={draft} readOnly={sending} onChange={event => { setDraft(event.target.value); operation.current = null; setSendError(""); }} />
      <p id="message-shortcuts" className="messages-thread__hint">Enter to send · Ctrl or Cmd + Enter for a new line</p>
      {sendError && <p role="alert">{sendError}{sendErrorRetryable ? " Your text is kept so you can try again." : ""}</p>}
      <div className="messages-composer__actions"><span>{draft.length}/2000</span><button className="messages-primary" type="submit" disabled={sending || !draft.trim() || (!isNew && !conversation) || (isNew && Boolean(recipient) && !name)}>{sending ? "Sending…" : "Send message"}</button></div>
    </form>
    {confirmDelete && <ConversationDeleteDialog description="This removes the conversation from your inbox only. The other person keeps their history. A new message will bring it back." onClose={() => setConfirmDelete(false)} onConfirm={async () => {
      await deletePrivateConversation(session, id); onDeleted(); navigate("/messages", { replace: true });
    }} />}
  </section>;
}
