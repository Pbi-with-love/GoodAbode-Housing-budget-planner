import { useEffect, useState } from "react";
import type { AuthSession } from "../lib/auth";
import { MESSAGE_READ_EVENT, unreadMessageCount } from "../services/messagingService";

export default function MessageUnreadBadge({ session }: { session: AuthSession }) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let pending = false;
    let refreshAgain = false;
    async function refresh() {
      if (controller.signal.aborted || document.hidden) return;
      if (pending) { refreshAgain = true; return; }
      pending = true;
      try {
        const next = await unreadMessageCount(session, controller.signal);
        if (!controller.signal.aborted) setCount(next);
      } catch { /* Leave navigation usable when messaging is unavailable. */ }
      finally {
        pending = false;
        if (refreshAgain) { refreshAgain = false; void refresh(); }
      }
    }
    void refresh();
    const timer = window.setInterval(() => void refresh(), 5000);
    const update = () => { void refresh(); };
    window.addEventListener(MESSAGE_READ_EVENT, update);
    window.addEventListener("focus", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      controller.abort(); window.clearInterval(timer);
      window.removeEventListener(MESSAGE_READ_EVENT, update);
      window.removeEventListener("focus", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, [session]);
  return count > 0 ? <><span className="nav-message-badge" aria-hidden="true">{count > 99 ? "+99+" : `+${count}`}</span><span className="visually-hidden">{`, ${count} unread ${count === 1 ? "message" : "messages"}`}</span></> : null;
}
