import { useEffect, useState } from "react";
import type { AuthSession } from "../lib/auth";
import { useSocialRealtime } from "../realtime/SocialRealtimeContext";
import { MESSAGE_READ_EVENT, unreadMessageCount } from "../services/messagingService";

const FALLBACK_POLL_MS = 5000;
const REALTIME_SAFETY_POLL_MS = 60_000;
const COALESCE_MS = 100;

export default function MessageUnreadBadge({ session }: { session: AuthSession }) {
  const realtime = useSocialRealtime();
  const [count, setCount] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let pending = false;
    let refreshAgain = false;
    let coalesceTimer: number | undefined;
    let lastRefreshAt = 0;

    async function refresh() {
      if (controller.signal.aborted || document.hidden) return;
      if (pending) {
        refreshAgain = true;
        return;
      }
      pending = true;
      lastRefreshAt = Date.now();
      try {
        const next = await unreadMessageCount(session, controller.signal);
        if (!controller.signal.aborted) setCount(next);
      } catch {
        /* Leave navigation usable when messaging is unavailable. */
      } finally {
        pending = false;
        if (refreshAgain && !controller.signal.aborted) {
          refreshAgain = false;
          void refresh();
        }
      }
    }

    function refreshNow() {
      if (coalesceTimer !== undefined) {
        window.clearTimeout(coalesceTimer);
        coalesceTimer = undefined;
      }
      void refresh();
    }

    function scheduleCoalescedRefresh() {
      if (controller.signal.aborted) return;
      if (pending) {
        refreshAgain = true;
        return;
      }
      if (coalesceTimer !== undefined) return;
      coalesceTimer = window.setTimeout(() => {
        coalesceTimer = undefined;
        void refresh();
      }, COALESCE_MS);
    }

    void refresh();

    const wasConnectedOnMount = realtime?.getStatus() === "connected";
    let reconciledFirstConnect = wasConnectedOnMount;
    const offStatus = realtime?.onStatusChange((nextStatus) => {
      if (nextStatus === "connected" && !reconciledFirstConnect) {
        reconciledFirstConnect = true;
        refreshNow();
      }
    });

    const offEvent = realtime?.onEvent((event) => {
      if (event.resource === "message" || event.resource === "conversation") {
        scheduleCoalescedRefresh();
      }
    });
    const offResync = realtime?.onResync(() => {
      reconciledFirstConnect = true;
      refreshNow();
    });

    const timer = window.setInterval(() => {
      if (realtime && Date.now() - lastRefreshAt < REALTIME_SAFETY_POLL_MS - 1000) {
        return;
      }
      void refresh();
    }, realtime ? REALTIME_SAFETY_POLL_MS : FALLBACK_POLL_MS);

    window.addEventListener(MESSAGE_READ_EVENT, refreshNow);
    if (!realtime) {
      window.addEventListener("focus", refreshNow);
      document.addEventListener("visibilitychange", refreshNow);
    }

    return () => {
      controller.abort();
      if (coalesceTimer !== undefined) window.clearTimeout(coalesceTimer);
      window.clearInterval(timer);
      offStatus?.();
      offEvent?.();
      offResync?.();
      window.removeEventListener(MESSAGE_READ_EVENT, refreshNow);
      if (!realtime) {
        window.removeEventListener("focus", refreshNow);
        document.removeEventListener("visibilitychange", refreshNow);
      }
    };
  }, [session, realtime]);

  return count > 0 ? (
    <>
      <span className="nav-message-badge" aria-hidden="true">
        {count > 99 ? "+99+" : `+${count}`}
      </span>
      <span className="visually-hidden">{`, ${count} unread ${count === 1 ? "message" : "messages"}`}</span>
    </>
  ) : null;
}
