import { createContext, useContext, useEffect, useMemo, useRef } from "react";

export type SocialTarget =
  | { kind: "feed" }
  | { kind: "group"; id: string }
  | { kind: "post"; id: string };

export type SocialResource =
  | "group"
  | "membership"
  | "post"
  | "comment"
  | "conversation"
  | "message";

export type SocialAction = "created" | "updated" | "deleted";

export type SocialChangedEvent = {
  v: 1;
  event_id: string;
  resource: SocialResource;
  action: SocialAction;
  id: string;
  group_id?: string | null;
  post_id?: string;
  conversation_id?: string;
};

export type SocialResyncReason = "resync" | "reconnect" | "focus" | "poll";

export type SocialRealtimeStatus = "disconnected" | "connecting" | "connected";

export type SocialRealtimeClient = {
  connect: () => void;
  disconnect: () => void;
  subscribe: (target: SocialTarget) => Promise<boolean>;
  unsubscribe: (target: SocialTarget) => Promise<void>;
  onEvent: (listener: (event: SocialChangedEvent) => void) => () => void;
  onResync: (listener: (reason: SocialResyncReason) => void) => () => void;
  getStatus: () => SocialRealtimeStatus;
  onStatusChange: (
    listener: (status: SocialRealtimeStatus) => void,
  ) => () => void;
};

export function socialTargetKey(target: SocialTarget): string {
  return target.kind === "feed" ? "feed" : `${target.kind}:${target.id}`;
}

export function isSocialChangedEvent(value: unknown): value is SocialChangedEvent {
  if (typeof value !== "object" || value === null) return false;
  const event = value as Record<string, unknown>;
  const validResources = new Set<string>([
    "group",
    "membership",
    "post",
    "comment",
    "conversation",
    "message",
  ]);
  const validActions = new Set<string>(["created", "updated", "deleted"]);
  return (
    event.v === 1 &&
    typeof event.event_id === "string" &&
    typeof event.resource === "string" &&
    validResources.has(event.resource) &&
    typeof event.action === "string" &&
    validActions.has(event.action) &&
    typeof event.id === "string" &&
    (event.group_id === undefined ||
      event.group_id === null ||
      typeof event.group_id === "string") &&
    (event.post_id === undefined || typeof event.post_id === "string") &&
    (event.conversation_id === undefined ||
      typeof event.conversation_id === "string")
  );
}

// Safe default null so isolated unit tests that don't mount SocialRealtimeProvider still work.
export const SocialRealtimeContext = createContext<SocialRealtimeClient | null>(
  null,
);

export function useSocialRealtime(): SocialRealtimeClient | null {
  return useContext(SocialRealtimeContext);
}

export type SocialLiveSyncOptions = {
  enabled: boolean;
  targets?: readonly SocialTarget[];
  /** Changing refreshKey triggers a fresh fetch without re-subscribing socket rooms. */
  refreshKey?: string | number;
  matchesEvent?: (event: SocialChangedEvent) => boolean;
  /** Optional custom handler; return false to suppress the automatic coalesced refetch. */
  onEvent?: (event: SocialChangedEvent) => boolean | void;
  onRefresh: (
    reason: "initial" | "event" | SocialResyncReason,
    signal: AbortSignal,
  ) => Promise<void> | void;
  coalesceMs?: number;
  pollIntervalMs?: number;
};

/**
 * Coordinates subscribe-then-fetch, burst coalescing, in-flight hint replay,
 * and resync on reconnect / social.resync / tab focus / 60 s active polling.
 */
export function useSocialLiveSync({
  enabled,
  targets = [],
  refreshKey,
  matchesEvent,
  onEvent,
  onRefresh,
  coalesceMs = 120,
  pollIntervalMs = 60_000,
}: SocialLiveSyncOptions): void {
  const client = useSocialRealtime();
  const callbacksRef = useRef({ matchesEvent, onEvent, onRefresh });
  useEffect(() => {
    callbacksRef.current = { matchesEvent, onEvent, onRefresh };
  });

  const targetsSignature = [...new Set(targets.map(socialTargetKey))]
    .sort()
    .join("|");

  const targetList = useMemo<SocialTarget[]>(() => {
    if (!targetsSignature) return [];
    return targetsSignature.split("|").map((key): SocialTarget => {
      if (key === "feed") return { kind: "feed" };
      const sep = key.indexOf(":");
      const kind = key.slice(0, sep) as "group" | "post";
      return { kind, id: key.slice(sep + 1) };
    });
  }, [targetsSignature]);

  const triggerRef = useRef<
    ((reason: "initial" | "event" | SocialResyncReason) => void) | null
  >(null);
  const readyRef = useRef(false);
  const initialRefreshKeyRef = useRef(refreshKey);
  const activeTargetsRef = useRef<Map<string, SocialTarget>>(new Map());
  const pendingSubscribesRef = useRef<Promise<void>>(Promise.resolve());

  // Diff target subscriptions without tearing down unchanged rooms when targets grow/shrink.
  // Declared before the core sync effect so initial mount registers pendingSubscribesRef first.
  useEffect(() => {
    if (!enabled || !client) return;

    const nextMap = new Map<string, SocialTarget>();
    for (const target of targetList) {
      nextMap.set(socialTargetKey(target), target);
    }

    const prevMap = activeTargetsRef.current;
    const removed: SocialTarget[] = [];
    for (const [key, target] of prevMap) {
      if (!nextMap.has(key)) {
        removed.push(target);
        prevMap.delete(key);
      }
    }

    const added: SocialTarget[] = [];
    for (const [key, target] of nextMap) {
      if (!prevMap.has(key)) {
        added.push(target);
        prevMap.set(key, target);
      }
    }

    for (const target of removed) {
      void client.unsubscribe(target).catch(() => {});
    }

    if (added.length === 0) return;

    const wasAlreadyReady = readyRef.current;
    let cancelled = false;
    const joinAll = Promise.all(
      added.map((target) => client.subscribe(target).catch(() => false)),
    ).then((results) => {
      if (cancelled) return;
      // If a newly added dynamic target (e.g. parent group) was rejected while connected,
      // trigger one refresh so a concurrent deletion is surfaced immediately.
      if (
        wasAlreadyReady &&
        client.getStatus() === "connected" &&
        results.some((ok) => !ok)
      ) {
        triggerRef.current?.("event");
      }
    });

    pendingSubscribesRef.current = joinAll;
    return () => {
      cancelled = true;
    };
  }, [enabled, client, targetList]);

  useEffect(() => {
    if (!enabled) {
      readyRef.current = false;
      triggerRef.current = null;
      return;
    }

    let disposed = false;
    let inFlight = false;
    let runSeq = 0;
    let pendingReason: "initial" | "event" | SocialResyncReason | null = null;
    let coalesceTimer: number | undefined;
    let activeController: AbortController | null = null;

    const runRefresh = async (
      reason: "initial" | "event" | SocialResyncReason,
    ) => {
      if (disposed) return;
      if ((reason === "poll" || reason === "focus") && document.hidden) return;
      if (inFlight) {
        pendingReason = reason;
        return;
      }
      inFlight = true;
      const mySeq = ++runSeq;
      const controller = new AbortController();
      activeController = controller;
      try {
        if (reason === "initial") {
          await pendingSubscribesRef.current;
          if (disposed || mySeq !== runSeq || controller.signal.aborted) return;
          readyRef.current = true;
        }
        await callbacksRef.current.onRefresh(reason, controller.signal);
      } catch {
        // Callers handle and display their own REST errors.
      } finally {
        if (mySeq === runSeq) {
          if (activeController === controller) {
            activeController = null;
          }
          inFlight = false;
          if (!disposed && pendingReason !== null) {
            const nextReason = pendingReason;
            pendingReason = null;
            void runRefresh(nextReason);
          }
        }
      }
    };

    const scheduleCoalesced = (
      reason: "initial" | "event" | SocialResyncReason,
    ) => {
      if (disposed) return;
      if (inFlight) {
        pendingReason = reason;
        return;
      }
      if (coalesceMs <= 0 || reason !== "event") {
        if (coalesceTimer !== undefined) {
          window.clearTimeout(coalesceTimer);
          coalesceTimer = undefined;
        }
        void runRefresh(reason);
        return;
      }
      if (coalesceTimer !== undefined) return;
      coalesceTimer = window.setTimeout(() => {
        coalesceTimer = undefined;
        void runRefresh("event");
      }, coalesceMs);
    };

    triggerRef.current = (reason) => {
      if (reason === "initial") {
        activeController?.abort();
        activeController = null;
        runSeq += 1;
        inFlight = false;
        pendingReason = null;
      }
      scheduleCoalesced(reason);
    };

    const offEvent = client?.onEvent((event) => {
      if (disposed) return;
      const matches = callbacksRef.current.matchesEvent;
      if (matches && !matches(event)) return;
      const shouldRefetch = callbacksRef.current.onEvent?.(event);
      if (shouldRefetch === false) return;
      scheduleCoalesced("event");
    });

    const offResync = client?.onResync((reason) => {
      if (disposed) return;
      if (!readyRef.current && reason === "reconnect") return;
      scheduleCoalesced(reason);
    });

    let fallbackTimer: number | undefined;
    const onFocusOrVisible = () => {
      if (!document.hidden) scheduleCoalesced("focus");
    };
    if (!client) {
      window.addEventListener("focus", onFocusOrVisible);
      document.addEventListener("visibilitychange", onFocusOrVisible);
      if (pollIntervalMs > 0) {
        fallbackTimer = window.setInterval(() => {
          if (!document.hidden) scheduleCoalesced("poll");
        }, pollIntervalMs);
      }
    }

    readyRef.current = false;
    initialRefreshKeyRef.current = refreshKey;
    void runRefresh("initial");

    const targetsMap = activeTargetsRef.current;

    return () => {
      disposed = true;
      readyRef.current = false;
      triggerRef.current = null;
      runSeq += 1;
      activeController?.abort();
      activeController = null;
      if (coalesceTimer !== undefined) window.clearTimeout(coalesceTimer);
      if (fallbackTimer !== undefined) window.clearInterval(fallbackTimer);
      offEvent?.();
      offResync?.();
      if (!client) {
        window.removeEventListener("focus", onFocusOrVisible);
        document.removeEventListener("visibilitychange", onFocusOrVisible);
      }
      if (client) {
        for (const target of targetsMap.values()) {
          void client.unsubscribe(target).catch(() => {});
        }
      }
      targetsMap.clear();
      pendingSubscribesRef.current = Promise.resolve();
    };
    // refreshKey is handled by the dedicated effect below so search/page changes do not resubscribe.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, client, coalesceMs, pollIntervalMs]);

  useEffect(() => {
    if (!enabled || !readyRef.current) return;
    if (initialRefreshKeyRef.current === refreshKey) return;
    initialRefreshKeyRef.current = refreshKey;
    triggerRef.current?.("initial");
  }, [enabled, refreshKey]);
}
