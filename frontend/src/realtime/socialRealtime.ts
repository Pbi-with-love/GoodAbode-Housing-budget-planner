import { io, type Socket } from "socket.io-client";
import {
  isSocialChangedEvent,
  socialTargetKey,
  type SocialChangedEvent,
  type SocialRealtimeClient,
  type SocialRealtimeStatus,
  type SocialResyncReason,
  type SocialTarget,
} from "./SocialRealtimeContext";

export type SocialRealtimeOptions = {
  ioFactory?: typeof io;
  ackTimeoutMs?: number;
  pollIntervalMs?: number;
};

type SubscriptionEntry = {
  target: SocialTarget;
  count: number;
  joinPromise?: Promise<boolean>;
};

const DEFAULT_ACK_TIMEOUT_MS = 4000;
const DEFAULT_POLL_INTERVAL_MS = 60_000;
const FOCUS_COALESCE_MS = 50;

function normalizeTarget(raw: unknown): SocialTarget | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const keys = Object.keys(obj);
  if (obj.kind === "feed" && keys.length === 1) {
    return { kind: "feed" };
  }
  if (
    (obj.kind === "group" || obj.kind === "post") &&
    keys.length === 2 &&
    typeof obj.id === "string" &&
    obj.id.trim().length > 0
  ) {
    return { kind: obj.kind, id: obj.id };
  }
  return null;
}

export function createSocialRealtimeClient(
  token: string,
  options: SocialRealtimeOptions = {},
): SocialRealtimeClient {
  const ioFactory = options.ioFactory ?? io;
  const ackTimeoutMs = options.ackTimeoutMs ?? DEFAULT_ACK_TIMEOUT_MS;
  const pollIntervalMs = options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS;

  const socket: Socket = ioFactory({
    path: "/api/social/socket.io",
    transports: ["websocket"],
    auth: { token },
    autoConnect: false,
    reconnection: true,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 15000,
  });

  const subscriptions = new Map<string, SubscriptionEntry>();
  const eventListeners = new Set<(event: SocialChangedEvent) => void>();
  const resyncListeners = new Set<(reason: SocialResyncReason) => void>();
  const statusListeners = new Set<(status: SocialRealtimeStatus) => void>();
  const connectWaiters = new Set<(connected: boolean) => void>();
  const pendingAckCancels = new Set<() => void>();

  let status: SocialRealtimeStatus = "disconnected";
  let hasConnectedBefore = false;
  let needsResyncOnConnect = false;
  let serverReconnectTimer: number | undefined;
  let serverReconnectAttempts = 0;
  let disposed = false;
  let attached = false;
  let pollTimer: number | undefined;
  let lastFocusResyncAt = -Infinity;

  function clearServerReconnectTimer() {
    if (serverReconnectTimer !== undefined) {
      window.clearTimeout(serverReconnectTimer);
      serverReconnectTimer = undefined;
    }
  }

  function setStatus(next: SocialRealtimeStatus) {
    if (status === next) return;
    status = next;
    for (const listener of [...statusListeners]) {
      listener(next);
    }
  }

  function flushConnectWaiters(connected: boolean) {
    const waiters = [...connectWaiters];
    connectWaiters.clear();
    for (const resolve of waiters) {
      resolve(connected);
    }
  }

  function notifyResync(reason: SocialResyncReason) {
    if (disposed) return;
    for (const listener of [...resyncListeners]) {
      listener(reason);
    }
  }

  function waitForConnect(timeoutMs: number): Promise<boolean> {
    if (status === "connected") return Promise.resolve(true);
    if (disposed || status === "disconnected") return Promise.resolve(false);

    return new Promise<boolean>((resolve) => {
      let settled = false;
      const done = (connected: boolean) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        connectWaiters.delete(done);
        resolve(connected);
      };
      const timer = window.setTimeout(() => done(false), Math.max(0, timeoutMs));
      connectWaiters.add(done);
    });
  }

  function emitWithAck(
    eventName: "subscribe" | "unsubscribe",
    target: SocialTarget,
    timeoutMs: number,
  ): Promise<boolean> {
    if (disposed || status !== "connected") return Promise.resolve(false);

    return new Promise<boolean>((resolve) => {
      let settled = false;
      const finish = (ok: boolean) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        pendingAckCancels.delete(cancel);
        resolve(ok);
      };
      const cancel = () => finish(false);
      const timer = window.setTimeout(cancel, Math.max(0, timeoutMs));
      pendingAckCancels.add(cancel);

      socket.emit(eventName, target, (ack: unknown) => {
        const ok =
          typeof ack === "object" &&
          ack !== null &&
          (ack as { ok?: unknown }).ok === true;
        finish(ok);
      });
    });
  }

  function startJoin(key: string, entry: SubscriptionEntry): Promise<boolean> {
    const promise = (async () => {
      const deadline = Date.now() + ackTimeoutMs;

      // Allow a parent effect (e.g. SocialRealtimeProvider) in the same React commit
      // to call connect() before deciding the client is disconnected.
      if (status === "disconnected" && !disposed) {
        await Promise.resolve();
      }

      if (disposed || status === "disconnected" || subscriptions.get(key) !== entry) {
        return false;
      }

      if (status === "connecting") {
        const connected = await waitForConnect(deadline - Date.now());
        if (
          !connected ||
          disposed ||
          getStatus() !== "connected" ||
          subscriptions.get(key) !== entry
        ) {
          return false;
        }
      }

      return emitWithAck("subscribe", entry.target, deadline - Date.now());
    })();

    const tracked = promise.then((ok) => {
      if (!ok) {
        if (!disposed) {
          needsResyncOnConnect = true;
        }
        if (entry.joinPromise === tracked) {
          entry.joinPromise = undefined;
        }
      }
      return ok;
    });

    entry.joinPromise = tracked;
    return tracked;
  }

  const handleConnect = () => {
    if (disposed) return;
    clearServerReconnectTimer();
    serverReconnectAttempts = 0;
    const shouldResync = hasConnectedBefore || needsResyncOnConnect;
    hasConnectedBefore = true;
    needsResyncOnConnect = false;
    setStatus("connected");
    flushConnectWaiters(true);

    if (shouldResync) {
      const joins: Promise<boolean>[] = [];
      for (const [key, entry] of subscriptions) {
        joins.push(entry.joinPromise ?? startJoin(key, entry));
      }
      void Promise.all(joins).then(() => {
        if (!disposed && status === "connected") {
          notifyResync("reconnect");
        }
      });
    } else {
      for (const [key, entry] of subscriptions) {
        if (!entry.joinPromise) {
          void startJoin(key, entry);
        }
      }
    }
  };

  const handleDisconnect = (reason?: string) => {
    if (disposed) return;
    setStatus("disconnected");
    flushConnectWaiters(false);
    for (const cancel of [...pendingAckCancels]) {
      cancel();
    }
    for (const entry of subscriptions.values()) {
      entry.joinPromise = undefined;
    }

    // socket.io-client does not auto-reconnect after a server-initiated disconnect.
    if (reason === "io server disconnect") {
      clearServerReconnectTimer();
      const delayMs = Math.min(15_000, 1000 * 2 ** Math.min(serverReconnectAttempts, 4));
      serverReconnectAttempts += 1;
      serverReconnectTimer = window.setTimeout(() => {
        serverReconnectTimer = undefined;
        if (disposed || status !== "disconnected") return;
        setStatus("connecting");
        socket.connect();
      }, delayMs);
    }
  };

  const handleConnectError = (err?: unknown) => {
    if (disposed) return;
    needsResyncOnConnect = true;
    const message = err instanceof Error ? err.message : "";
    if (message === "unauthorized") {
      clearServerReconnectTimer();
    }
    setStatus("disconnected");
    flushConnectWaiters(false);
  };

  const handleReconnectAttempt = () => {
    if (disposed) return;
    setStatus("connecting");
  };

  const handleSocialChanged = (payload: unknown) => {
    if (disposed || !isSocialChangedEvent(payload)) return;
    for (const listener of [...eventListeners]) {
      listener(payload);
    }
  };

  const handleSocialResync = () => {
    notifyResync("resync");
  };

  const handleFocusOrVisible = () => {
    if (disposed || document.hidden) return;
    const now = Date.now();
    if (now - lastFocusResyncAt < FOCUS_COALESCE_MS) return;
    lastFocusResyncAt = now;
    notifyResync("focus");
  };

  function connect() {
    if (status !== "disconnected") return;
    clearServerReconnectTimer();
    serverReconnectAttempts = 0;
    disposed = false;
    hasConnectedBefore = false;
    needsResyncOnConnect = false;
    lastFocusResyncAt = -Infinity;

    if (!attached) {
      attached = true;
      socket.on("connect", handleConnect);
      socket.on("disconnect", handleDisconnect);
      socket.on("connect_error", handleConnectError);
      socket.on("social.changed", handleSocialChanged);
      socket.on("social.resync", handleSocialResync);
      socket.io?.on?.("reconnect_attempt", handleReconnectAttempt);
      window.addEventListener("focus", handleFocusOrVisible);
      document.addEventListener("visibilitychange", handleFocusOrVisible);
    }

    if (pollIntervalMs > 0 && pollTimer === undefined) {
      pollTimer = window.setInterval(() => {
        if (!document.hidden) {
          notifyResync("poll");
        }
      }, pollIntervalMs);
    }

    setStatus("connecting");
    socket.connect();
  }

  function disconnect() {
    disposed = true;
    hasConnectedBefore = false;
    needsResyncOnConnect = false;
    clearServerReconnectTimer();
    serverReconnectAttempts = 0;

    if (pollTimer !== undefined) {
      window.clearInterval(pollTimer);
      pollTimer = undefined;
    }

    if (attached) {
      attached = false;
      socket.off("connect", handleConnect);
      socket.off("disconnect", handleDisconnect);
      socket.off("connect_error", handleConnectError);
      socket.off("social.changed", handleSocialChanged);
      socket.off("social.resync", handleSocialResync);
      socket.io?.off?.("reconnect_attempt", handleReconnectAttempt);
      window.removeEventListener("focus", handleFocusOrVisible);
      document.removeEventListener("visibilitychange", handleFocusOrVisible);
    }

    flushConnectWaiters(false);
    for (const cancel of [...pendingAckCancels]) {
      cancel();
    }
    subscriptions.clear();
    socket.disconnect();
    setStatus("disconnected");
  }

  async function subscribe(rawTarget: SocialTarget): Promise<boolean> {
    const target = normalizeTarget(rawTarget);
    if (!target) return false;

    const key = socialTargetKey(target);
    const existing = subscriptions.get(key);
    if (existing) {
      existing.count += 1;
      return existing.joinPromise ?? startJoin(key, existing);
    }

    const entry: SubscriptionEntry = { target, count: 1 };
    subscriptions.set(key, entry);
    return startJoin(key, entry);
  }

  async function unsubscribe(rawTarget: SocialTarget): Promise<void> {
    const target = normalizeTarget(rawTarget);
    if (!target) return;

    const key = socialTargetKey(target);
    const existing = subscriptions.get(key);
    if (!existing) return;

    existing.count -= 1;
    if (existing.count > 0) return;

    subscriptions.delete(key);
    if (status === "connected" && !disposed) {
      await emitWithAck("unsubscribe", target, ackTimeoutMs);
    }
  }

  function onEvent(listener: (event: SocialChangedEvent) => void): () => void {
    eventListeners.add(listener);
    return () => {
      eventListeners.delete(listener);
    };
  }

  function onResync(listener: (reason: SocialResyncReason) => void): () => void {
    resyncListeners.add(listener);
    return () => {
      resyncListeners.delete(listener);
    };
  }

  function getStatus(): SocialRealtimeStatus {
    return status;
  }

  function onStatusChange(
    listener: (nextStatus: SocialRealtimeStatus) => void,
  ): () => void {
    statusListeners.add(listener);
    return () => {
      statusListeners.delete(listener);
    };
  }

  return {
    connect,
    disconnect,
    subscribe,
    unsubscribe,
    onEvent,
    onResync,
    getStatus,
    onStatusChange,
  };
}
