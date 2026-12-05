import { act, render } from "@testing-library/react";
import { createElement, useEffect } from "react";
import type { io, Socket } from "socket.io-client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthContext, type AuthContextValue } from "../auth/AuthContext";
import type { AuthSession } from "../lib/auth";
import {
  SocialRealtimeContext,
  useSocialLiveSync,
  useSocialRealtime,
  type SocialChangedEvent,
  type SocialRealtimeClient,
  type SocialResyncReason,
  type SocialTarget,
} from "./SocialRealtimeContext";
import { SocialRealtimeProvider } from "./SocialRealtimeProvider";
import { createSocialRealtimeClient } from "./socialRealtime";

type Handler = (...args: unknown[]) => void;

interface MockSocket {
  connected: boolean;
  on: ReturnType<typeof vi.fn>;
  off: ReturnType<typeof vi.fn>;
  emit: ReturnType<typeof vi.fn>;
  connect: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
  io: {
    on: ReturnType<typeof vi.fn>;
    off: ReturnType<typeof vi.fn>;
    trigger: (event: string, ...args: unknown[]) => void;
  };
  trigger: (event: string, ...args: unknown[]) => void;
  emitted: Array<{ event: string; payload: unknown; ack?: (res: unknown) => void }>;
}

function createMockSocket(): MockSocket {
  const listeners = new Map<string, Set<Handler>>();
  const managerListeners = new Map<string, Set<Handler>>();
  const emitted: MockSocket["emitted"] = [];

  const mock: MockSocket = {
    connected: false,
    emitted,
    on: vi.fn((event: string, cb: Handler) => {
      let set = listeners.get(event);
      if (!set) {
        set = new Set();
        listeners.set(event, set);
      }
      set.add(cb);
      return mock;
    }),
    off: vi.fn((event: string, cb?: Handler) => {
      if (!cb) {
        listeners.delete(event);
      } else {
        listeners.get(event)?.delete(cb);
      }
      return mock;
    }),
    emit: vi.fn((event: string, payload?: unknown, ack?: (res: unknown) => void) => {
      emitted.push({ event, payload, ack });
      return mock;
    }),
    connect: vi.fn(() => mock),
    disconnect: vi.fn(() => {
      mock.connected = false;
      return mock;
    }),
    io: {
      on: vi.fn((event: string, cb: Handler) => {
        let set = managerListeners.get(event);
        if (!set) {
          set = new Set();
          managerListeners.set(event, set);
        }
        set.add(cb);
      }),
      off: vi.fn((event: string, cb?: Handler) => {
        if (!cb) managerListeners.delete(event);
        else managerListeners.get(event)?.delete(cb);
      }),
      trigger(event: string, ...args: unknown[]) {
        for (const cb of [...(managerListeners.get(event) ?? [])]) {
          cb(...args);
        }
      },
    },
    trigger(event: string, ...args: unknown[]) {
      if (event === "connect") mock.connected = true;
      if (event === "disconnect") mock.connected = false;
      for (const cb of [...(listeners.get(event) ?? [])]) {
        cb(...args);
      }
    },
  };

  return mock;
}

function makeEvent(overrides: Partial<SocialChangedEvent> = {}): SocialChangedEvent {
  return {
    v: 1,
    event_id: "evt-1",
    resource: "post",
    action: "created",
    id: "p1",
    group_id: null,
    ...overrides,
  };
}

function setDocumentHidden(hidden: boolean) {
  Object.defineProperty(document, "hidden", {
    configurable: true,
    value: hidden,
  });
}

describe("createSocialRealtimeClient", () => {
  beforeEach(() => {
    setDocumentHidden(false);
  });

  afterEach(() => {
    vi.useRealTimers();
    setDocumentHidden(false);
  });

  it("configures socket.io-client with path, websocket transport, handshake auth, and reconnection without token in URL", () => {
    const socket = createMockSocket();
    const ioFactory = vi.fn(() => socket as unknown as Socket) as unknown as typeof io;

    const client = createSocialRealtimeClient("secret-token-123", { ioFactory });
    expect(ioFactory).toHaveBeenCalledTimes(1);
    expect(ioFactory).toHaveBeenCalledWith({
      path: "/api/social/socket.io",
      transports: ["websocket"],
      auth: { token: "secret-token-123" },
      autoConnect: false,
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 15000,
    });
    expect(client.getStatus()).toBe("disconnected");

    client.connect();
    expect(client.getStatus()).toBe("connecting");
    expect(socket.connect).toHaveBeenCalledTimes(1);

    socket.trigger("connect");
    expect(client.getStatus()).toBe("connected");

    client.disconnect();
    expect(socket.disconnect).toHaveBeenCalledTimes(1);
    expect(client.getStatus()).toBe("disconnected");
  });

  it("rejects non-whitelisted subscribe/unsubscribe targets without emitting", async () => {
    const socket = createMockSocket();
    const ioFactory = vi.fn(() => socket as unknown as Socket) as unknown as typeof io;
    const client = createSocialRealtimeClient("tok", { ioFactory });
    client.connect();
    socket.trigger("connect");

    const invalidTargets = [
      { kind: "user", id: "u1" },
      { kind: "conversation", id: "c1" },
      { kind: "group", id: "" },
      { kind: "feed", extra: true },
      "user:u1",
      null,
    ];

    for (const target of invalidTargets) {
      const ok = await client.subscribe(target as unknown as SocialTarget);
      expect(ok).toBe(false);
      await client.unsubscribe(target as unknown as SocialTarget);
    }

    expect(socket.emit).not.toHaveBeenCalled();
    client.disconnect();
  });

  it("ref-counts subscriptions, deduplicates concurrent joins, and bounds ack wait with timeout", async () => {
    vi.useFakeTimers();
    const socket = createMockSocket();
    const ioFactory = vi.fn(() => socket as unknown as Socket) as unknown as typeof io;
    const client = createSocialRealtimeClient("tok", {
      ioFactory,
      ackTimeoutMs: 500,
    });
    client.connect();
    socket.trigger("connect");

    const target: SocialTarget = { kind: "group", id: "g1" };
    const p1 = client.subscribe(target);
    const p2 = client.subscribe(target);

    expect(socket.emitted).toHaveLength(1);
    expect(socket.emitted[0]?.event).toBe("subscribe");
    expect(socket.emitted[0]?.payload).toEqual(target);

    socket.emitted[0]?.ack?.({ ok: true });
    await expect(Promise.all([p1, p2])).resolves.toEqual([true, true]);

    // First unsubscribe decrements ref-count from 2 to 1 without emitting
    await client.unsubscribe(target);
    expect(socket.emitted).toHaveLength(1);

    // Second unsubscribe drops ref-count to 0 and emits unsubscribe
    const unsubPromise = client.unsubscribe(target);
    expect(socket.emitted).toHaveLength(2);
    expect(socket.emitted[1]?.event).toBe("unsubscribe");
    expect(socket.emitted[1]?.payload).toEqual(target);
    socket.emitted[1]?.ack?.({ ok: true });
    await unsubPromise;

    // Missing ack resolves false on ackTimeoutMs so REST reads never hang
    const timedOut = client.subscribe({ kind: "post", id: "p1" });
    await vi.advanceTimersByTimeAsync(500);
    await expect(timedOut).resolves.toBe(false);

    client.disconnect();
  });

  it("re-subscribes all active targets and awaits their acks BEFORE notifying onResync('reconnect')", async () => {
    const socket = createMockSocket();
    const ioFactory = vi.fn(() => socket as unknown as Socket) as unknown as typeof io;
    const client = createSocialRealtimeClient("tok", { ioFactory });
    const order: string[] = [];

    client.onResync((reason) => {
      order.push(`resync:${reason}`);
    });

    client.connect();
    socket.trigger("connect");

    const subFeed = client.subscribe({ kind: "feed" });
    const subGroup = client.subscribe({ kind: "group", id: "g1" });
    socket.emitted[0]?.ack?.({ ok: true });
    socket.emitted[1]?.ack?.({ ok: true });
    await Promise.all([subFeed, subGroup]);

    // Network drop then reconnect
    socket.trigger("disconnect");
    expect(client.getStatus()).toBe("disconnected");
    socket.emitted.length = 0;

    socket.trigger("connect");
    expect(client.getStatus()).toBe("connected");
    expect(socket.emitted.map((e) => [e.event, e.payload])).toEqual([
      ["subscribe", { kind: "feed" }],
      ["subscribe", { kind: "group", id: "g1" }],
    ]);

    // Resync must NOT fire until all resubscribe acks resolve
    await Promise.resolve();
    expect(order).toEqual([]);

    socket.emitted[0]?.ack?.({ ok: true });
    await Promise.resolve();
    expect(order).toEqual([]);

    order.push("last-ack");
    socket.emitted[1]?.ack?.({ ok: true });
    await vi.waitFor(() => {
      expect(order).toEqual(["last-ack", "resync:reconnect"]);
    });

    client.disconnect();
  });

  it("forwards valid social.changed, social.resync, coalesced focus/visibilitychange, and 60s active poll", async () => {
    vi.useFakeTimers();
    const socket = createMockSocket();
    const ioFactory = vi.fn(() => socket as unknown as Socket) as unknown as typeof io;
    const client = createSocialRealtimeClient("tok", {
      ioFactory,
      pollIntervalMs: 60_000,
    });

    const events: SocialChangedEvent[] = [];
    const resyncs: SocialResyncReason[] = [];
    client.onEvent((event) => events.push(event));
    client.onResync((reason) => resyncs.push(reason));

    client.connect();
    socket.trigger("connect");

    // Valid event forwarded; malformed event ignored
    const valid = makeEvent({ event_id: "e1", resource: "comment", post_id: "p1" });
    socket.trigger("social.changed", valid);
    socket.trigger("social.changed", { v: 2, resource: "post" });
    expect(events).toEqual([valid]);

    // Server social.resync
    socket.trigger("social.resync");
    expect(resyncs).toEqual(["resync"]);

    // Focus + visibilitychange back-to-back within 50ms coalesce to one "focus"
    window.dispatchEvent(new Event("focus"));
    document.dispatchEvent(new Event("visibilitychange"));
    expect(resyncs).toEqual(["resync", "focus"]);

    // After 50ms, another visibilitychange triggers focus resync when visible
    await vi.advanceTimersByTimeAsync(60);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(resyncs).toEqual(["resync", "focus", "focus"]);

    // 60s active poll triggers when visible
    await vi.advanceTimersByTimeAsync(60_000);
    expect(resyncs).toEqual(["resync", "focus", "focus", "poll"]);

    // Hidden tab suppresses poll and visibilitychange
    setDocumentHidden(true);
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(resyncs).toEqual(["resync", "focus", "focus", "poll"]);

    // Disconnect stops timers and removes listeners
    setDocumentHidden(false);
    client.disconnect();
    await vi.advanceTimersByTimeAsync(120_000);
    window.dispatchEvent(new Event("focus"));
    expect(resyncs).toEqual(["resync", "focus", "focus", "poll"]);
  });

  it("resyncs after first successful connect when an earlier connect_error or timed-out join occurred", async () => {
    vi.useFakeTimers();
    const socket = createMockSocket();
    const ioFactory = vi.fn(() => socket as unknown as Socket) as unknown as typeof io;
    const client = createSocialRealtimeClient("tok", { ioFactory, ackTimeoutMs: 300 });

    const resyncs: SocialResyncReason[] = [];
    client.onResync((reason) => resyncs.push(reason));

    client.connect();
    socket.trigger("connect_error", new Error("transport error"));
    await expect(client.subscribe({ kind: "feed" })).resolves.toBe(false);

    // First real connect succeeds later -> must join active targets and emit reconnect resync
    socket.trigger("connect");
    expect(socket.emitted.map((e) => [e.event, e.payload])).toEqual([
      ["subscribe", { kind: "feed" }],
    ]);
    socket.emitted[0]?.ack?.({ ok: true });
    await vi.waitFor(() => {
      expect(resyncs).toEqual(["reconnect"]);
    });

    client.disconnect();
  });

  it("schedules reconnect with backoff on server-initiated disconnect and stops on unauthorized error", async () => {
    vi.useFakeTimers();
    const socket = createMockSocket();
    const ioFactory = vi.fn(() => socket as unknown as Socket) as unknown as typeof io;
    const client = createSocialRealtimeClient("tok", { ioFactory });

    client.connect();
    socket.trigger("connect");
    expect(socket.connect).toHaveBeenCalledTimes(1);

    // Server kicks socket -> client schedules reconnect after 1s
    socket.trigger("disconnect", "io server disconnect");
    expect(client.getStatus()).toBe("disconnected");

    await vi.advanceTimersByTimeAsync(1000);
    expect(socket.connect).toHaveBeenCalledTimes(2);
    expect(client.getStatus()).toBe("connecting");

    // Unauthorized connect_error cancels further retries
    socket.trigger("connect_error", new Error("unauthorized"));
    await vi.advanceTimersByTimeAsync(30_000);
    expect(socket.connect).toHaveBeenCalledTimes(2);

    client.disconnect();
  });
});

describe("useSocialLiveSync integration with SocialRealtimeClient", () => {
  afterEach(() => {
    vi.useRealTimers();
    setDocumentHidden(false);
  });

  it("waits for subscribe ack before initial fetch, replays hints arriving in flight, and coalesces bursts", async () => {
    vi.useFakeTimers();
    const socket = createMockSocket();
    const ioFactory = vi.fn(() => socket as unknown as Socket) as unknown as typeof io;
    const client = createSocialRealtimeClient("tok", {
      ioFactory,
      pollIntervalMs: 60_000,
    });
    client.connect();
    socket.trigger("connect");

    let resolveFetch!: () => void;
    const reasons: string[] = [];
    const onRefresh = vi.fn((reason: string) => {
      reasons.push(reason);
      if (reasons.length === 1) {
        return new Promise<void>((resolve) => {
          resolveFetch = resolve;
        });
      }
      return Promise.resolve();
    });

    function FeedProbe() {
      useSocialLiveSync({
        enabled: true,
        targets: [{ kind: "feed" }],
        matchesEvent: (event) => event.resource === "post",
        onRefresh,
        coalesceMs: 120,
      });
      return null;
    }

    const view = render(
      createElement(
        SocialRealtimeContext.Provider,
        { value: client },
        createElement(FeedProbe),
      ),
    );

    // Subscribe emitted, initial fetch MUST wait for ack
    expect(socket.emitted).toHaveLength(1);
    expect(socket.emitted[0]?.event).toBe("subscribe");
    expect(onRefresh).not.toHaveBeenCalled();

    // Ack subscribe -> initial fetch starts
    await act(async () => {
      socket.emitted[0]?.ack?.({ ok: true });
      await Promise.resolve();
    });
    expect(reasons).toEqual(["initial"]);

    // Event arrives while initial fetch is still in flight -> queued for follow-up
    await act(async () => {
      socket.trigger("social.changed", makeEvent({ event_id: "e-in-flight" }));
      await Promise.resolve();
    });
    expect(reasons).toEqual(["initial"]);

    // Finish initial fetch -> queued follow-up runs immediately
    await act(async () => {
      resolveFetch();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(reasons).toEqual(["initial", "event"]);

    // Burst of 3 rapid events coalesces into a single refetch after coalesceMs
    await act(async () => {
      socket.trigger("social.changed", makeEvent({ event_id: "b1" }));
      socket.trigger("social.changed", makeEvent({ event_id: "b2" }));
      socket.trigger("social.changed", makeEvent({ event_id: "b3" }));
      await vi.advanceTimersByTimeAsync(120);
    });
    expect(reasons).toEqual(["initial", "event", "event"]);

    // social.resync, focus, and 60s poll all trigger refetches
    await act(async () => {
      socket.trigger("social.resync");
      await Promise.resolve();
    });
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
      await Promise.resolve();
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(reasons).toEqual(["initial", "event", "event", "resync", "focus", "poll"]);

    view.unmount();
    client.disconnect();
  });

  it("prevents stale aborted refreshKey run from clobbering inFlight and causing concurrent fetches", async () => {
    const socket = createMockSocket();
    const ioFactory = vi.fn(() => socket as unknown as Socket) as unknown as typeof io;
    const client = createSocialRealtimeClient("tok", { ioFactory, pollIntervalMs: 0 });
    client.connect();
    socket.trigger("connect");

    const resolvers: Array<() => void> = [];
    let activeCalls = 0;
    let maxConcurrent = 0;
    const onRefresh = vi.fn((_reason: string, signal: AbortSignal) => {
      activeCalls += 1;
      maxConcurrent = Math.max(maxConcurrent, activeCalls);
      return new Promise<void>((resolve) => {
        const done = () => {
          activeCalls -= 1;
          resolve();
        };
        signal.addEventListener("abort", done, { once: true });
        resolvers.push(done);
      });
    });

    function PagedProbe({ page }: { page: number }) {
      useSocialLiveSync({
        enabled: true,
        targets: [{ kind: "feed" }],
        refreshKey: page,
        matchesEvent: () => true,
        onRefresh,
        coalesceMs: 0,
      });
      return null;
    }

    const view = render(
      createElement(
        SocialRealtimeContext.Provider,
        { value: client },
        createElement(PagedProbe, { page: 1 }),
      ),
    );
    await act(async () => {
      socket.emitted[0]?.ack?.({ ok: true });
      await Promise.resolve();
    });
    expect(onRefresh).toHaveBeenCalledTimes(1);

    // Page changes while run #1 is still in flight -> run #1 aborts and settles, run #2 starts
    view.rerender(
      createElement(
        SocialRealtimeContext.Provider,
        { value: client },
        createElement(PagedProbe, { page: 2 }),
      ),
    );
    await act(async () => {
      await Promise.resolve();
    });
    expect(onRefresh).toHaveBeenCalledTimes(2);

    // Event arrives while run #2 is STILL in flight -> MUST queue, NOT start run #3 concurrently
    await act(async () => {
      socket.trigger("social.changed", makeEvent({ event_id: "race-1" }));
      await Promise.resolve();
    });
    expect(onRefresh).toHaveBeenCalledTimes(2);
    expect(maxConcurrent).toBe(1);

    // Finish run #2 -> queued event triggers run #3 sequentially
    await act(async () => {
      resolvers[1]?.();
      await Promise.resolve();
    });
    expect(onRefresh).toHaveBeenCalledTimes(3);
    expect(maxConcurrent).toBe(1);

    resolvers[2]?.();
    view.unmount();
    client.disconnect();
  });

  it("diffs dynamic targets without unsubscribing unchanged targets or causing a duplicate initial fetch", async () => {
    const socket = createMockSocket();
    const ioFactory = vi.fn(() => socket as unknown as Socket) as unknown as typeof io;
    const client = createSocialRealtimeClient("tok", { ioFactory, pollIntervalMs: 0 });
    client.connect();
    socket.trigger("connect");

    const onRefresh = vi.fn(async () => {});

    function DynamicProbe({ groupId }: { groupId: string | null }) {
      const targets: SocialTarget[] = groupId
        ? [{ kind: "post", id: "p1" }, { kind: "group", id: groupId }]
        : [{ kind: "post", id: "p1" }];
      useSocialLiveSync({
        enabled: true,
        targets,
        refreshKey: "p1",
        onRefresh,
      });
      return null;
    }

    const view = render(
      createElement(
        SocialRealtimeContext.Provider,
        { value: client },
        createElement(DynamicProbe, { groupId: null }),
      ),
    );
    await act(async () => {
      socket.emitted[0]?.ack?.({ ok: true });
      await Promise.resolve();
    });
    expect(onRefresh).toHaveBeenCalledTimes(1);

    // Dynamically add parent group target -> should ONLY subscribe group, never unsubscribe post or refetch
    view.rerender(
      createElement(
        SocialRealtimeContext.Provider,
        { value: client },
        createElement(DynamicProbe, { groupId: "g1" }),
      ),
    );
    await act(async () => {
      socket.emitted[1]?.ack?.({ ok: true });
      await Promise.resolve();
    });
    expect(socket.emitted.map((e) => [e.event, e.payload])).toEqual([
      ["subscribe", { kind: "post", id: "p1" }],
      ["subscribe", { kind: "group", id: "g1" }],
    ]);
    expect(onRefresh).toHaveBeenCalledTimes(1);

    view.unmount();
    client.disconnect();
  });
});

describe("SocialRealtimeProvider", () => {
  it("creates one client per access token, connects on login, and disconnects on logout or token change", () => {
    const clients: Array<{ token: string; client: SocialRealtimeClient }> = [];
    const createClient = vi.fn((token: string): SocialRealtimeClient => {
      const client: SocialRealtimeClient = {
        connect: vi.fn(),
        disconnect: vi.fn(),
        subscribe: vi.fn(async () => true),
        unsubscribe: vi.fn(async () => {}),
        onEvent: vi.fn(() => () => {}),
        onResync: vi.fn(() => () => {}),
        getStatus: vi.fn(() => "connected" as const),
        onStatusChange: vi.fn(() => () => {}),
      };
      clients.push({ token, client });
      return client;
    });

    const observed: Array<SocialRealtimeClient | null> = [];
    function Consumer() {
      const rt = useSocialRealtime();
      useEffect(() => {
        observed.push(rt);
      }, [rt]);
      return null;
    }

    const makeAuth = (token: string | null): AuthContextValue => ({
      session: token
        ? ({
            access_token: token,
            token_type: "Bearer",
            expires_at: "2099-01-01",
            user: {
              id: "u1",
              name: "Alice",
              email: "alice@example.com",
              created_at: "2026-01-01",
            },
          } as AuthSession)
        : null,
      user: null,
      isAuthenticated: Boolean(token),
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(),
      updateProfile: vi.fn(),
    });

    // Logged out -> null client
    const view = render(
      createElement(
        AuthContext.Provider,
        { value: makeAuth(null) },
        createElement(
          SocialRealtimeProvider,
          { createClient, children: createElement(Consumer) },
        ),
      ),
    );
    expect(createClient).not.toHaveBeenCalled();
    expect(observed).toEqual([null]);

    // Login -> creates and connects one client
    view.rerender(
      createElement(
        AuthContext.Provider,
        { value: makeAuth("token-1") },
        createElement(
          SocialRealtimeProvider,
          { createClient, children: createElement(Consumer) },
        ),
      ),
    );
    expect(createClient).toHaveBeenCalledTimes(1);
    expect(clients[0]?.token).toBe("token-1");
    expect(clients[0]?.client.connect).toHaveBeenCalledTimes(1);
    expect(clients[0]?.client.disconnect).not.toHaveBeenCalled();

    // Same token re-render -> reuses same client without disconnecting
    view.rerender(
      createElement(
        AuthContext.Provider,
        { value: makeAuth("token-1") },
        createElement(
          SocialRealtimeProvider,
          { createClient, children: createElement(Consumer) },
        ),
      ),
    );
    expect(createClient).toHaveBeenCalledTimes(1);
    expect(clients[0]?.client.disconnect).not.toHaveBeenCalled();

    // Token change -> disconnects old, creates and connects new
    view.rerender(
      createElement(
        AuthContext.Provider,
        { value: makeAuth("token-2") },
        createElement(
          SocialRealtimeProvider,
          { createClient, children: createElement(Consumer) },
        ),
      ),
    );
    expect(clients[0]?.client.disconnect).toHaveBeenCalledTimes(1);
    expect(createClient).toHaveBeenCalledTimes(2);
    expect(clients[1]?.token).toBe("token-2");
    expect(clients[1]?.client.connect).toHaveBeenCalledTimes(1);

    // Logout -> disconnects active client and provides null
    view.rerender(
      createElement(
        AuthContext.Provider,
        { value: makeAuth(null) },
        createElement(
          SocialRealtimeProvider,
          { createClient, children: createElement(Consumer) },
        ),
      ),
    );
    expect(clients[1]?.client.disconnect).toHaveBeenCalledTimes(1);
    expect(observed.at(-1)).toBeNull();

    view.unmount();
  });
});
