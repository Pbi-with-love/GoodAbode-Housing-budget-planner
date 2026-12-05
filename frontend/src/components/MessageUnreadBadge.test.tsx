import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AuthSession } from "../lib/auth";
import {
  SocialRealtimeContext,
  type SocialChangedEvent,
  type SocialRealtimeClient,
  type SocialResyncReason,
} from "../realtime/SocialRealtimeContext";
import { MESSAGE_READ_EVENT, unreadMessageCount } from "../services/messagingService";
import MessageUnreadBadge from "./MessageUnreadBadge";
vi.mock("../services/messagingService", () => ({ MESSAGE_READ_EVENT: "messages-read", unreadMessageCount: vi.fn() }));
const session = { access_token: "token", token_type: "Bearer" } as AuthSession;
afterEach(() => { vi.useRealTimers(); vi.resetAllMocks(); });
describe("Messages navigation badge", () => {
  it("shows incoming unread messages and clears after reading", async () => {
    vi.mocked(unreadMessageCount).mockResolvedValueOnce(1).mockResolvedValueOnce(0);
    render(<MessageUnreadBadge session={session} />);
    expect(await screen.findByText("+1")).toBeInTheDocument();
    expect(screen.getByText(", 1 unread message")).toBeInTheDocument();
    act(() => window.dispatchEvent(new Event(MESSAGE_READ_EVENT)));
    await waitFor(() => expect(screen.queryByText("+1")).not.toBeInTheDocument());
  });
  it("polls every five seconds and stops on unmount", async () => {
    vi.useFakeTimers(); vi.mocked(unreadMessageCount).mockResolvedValueOnce(0).mockResolvedValueOnce(120);
    const view = render(<MessageUnreadBadge session={session} />);
    await act(async () => { await Promise.resolve(); });
    expect(view.container).toBeEmptyDOMElement();
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(screen.getByText("+99+")).toBeInTheDocument();
    expect(screen.getByText(", 120 unread messages")).toBeInTheDocument();
    const signal = vi.mocked(unreadMessageCount).mock.calls[0][1];
    view.unmount(); expect(signal?.aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(10000); expect(unreadMessageCount).toHaveBeenCalledTimes(2);
  });
  it("keeps navigation usable when the API fails", async () => {
    vi.mocked(unreadMessageCount).mockRejectedValue(new Error("Offline"));
    const view = render(<MessageUnreadBadge session={session} />);
    await waitFor(() => expect(unreadMessageCount).toHaveBeenCalled());
    expect(view.container).toBeEmptyDOMElement();
  });

  it("refreshes on realtime message/conversation events and resyncs without subscribing to extra rooms", async () => {
    vi.useFakeTimers();
    const eventListeners = new Set<(event: SocialChangedEvent) => void>();
    const resyncListeners = new Set<(reason: SocialResyncReason) => void>();
    const mockRealtime: SocialRealtimeClient = {
      connect: vi.fn(),
      disconnect: vi.fn(),
      subscribe: vi.fn(async () => true),
      unsubscribe: vi.fn(async () => {}),
      onEvent: vi.fn((cb) => {
        eventListeners.add(cb);
        return () => eventListeners.delete(cb);
      }),
      onResync: vi.fn((cb) => {
        resyncListeners.add(cb);
        return () => resyncListeners.delete(cb);
      }),
      getStatus: vi.fn(() => "connected" as const),
      onStatusChange: vi.fn(() => () => {}),
    };

    vi.mocked(unreadMessageCount)
      .mockResolvedValueOnce(0)
      .mockResolvedValueOnce(2)
      .mockResolvedValueOnce(5);

    render(
      <SocialRealtimeContext.Provider value={mockRealtime}>
        <MessageUnreadBadge session={session} />
      </SocialRealtimeContext.Provider>,
    );

    await act(async () => {
      await Promise.resolve();
    });
    expect(mockRealtime.subscribe).not.toHaveBeenCalled();
    expect(unreadMessageCount).toHaveBeenCalledTimes(1);

    // Unrelated community event does not trigger refresh
    await act(async () => {
      for (const cb of eventListeners) {
        cb({
          v: 1,
          event_id: "e-post",
          resource: "post",
          action: "created",
          id: "p1",
        });
      }
      await vi.advanceTimersByTimeAsync(200);
    });
    expect(unreadMessageCount).toHaveBeenCalledTimes(1);

    // Burst of message + conversation events coalesces into a single refresh
    await act(async () => {
      for (const cb of eventListeners) {
        cb({
          v: 1,
          event_id: "e-msg-1",
          resource: "message",
          action: "created",
          id: "m1",
          conversation_id: "c1",
        });
        cb({
          v: 1,
          event_id: "e-conv-1",
          resource: "conversation",
          action: "updated",
          id: "c1",
        });
      }
      await vi.advanceTimersByTimeAsync(150);
    });
    expect(unreadMessageCount).toHaveBeenCalledTimes(2);
    expect(screen.getByText("+2")).toBeInTheDocument();

    // Resync triggers immediate refresh
    await act(async () => {
      for (const cb of resyncListeners) {
        cb("resync");
      }
      await Promise.resolve();
    });
    expect(unreadMessageCount).toHaveBeenCalledTimes(3);
    expect(screen.getByText("+5")).toBeInTheDocument();
  });

  it("queues a follow-up refresh when a realtime hint arrives mid-fetch", async () => {
    const eventListeners = new Set<(event: SocialChangedEvent) => void>();
    const mockRealtime: SocialRealtimeClient = {
      connect: vi.fn(),
      disconnect: vi.fn(),
      subscribe: vi.fn(async () => true),
      unsubscribe: vi.fn(async () => {}),
      onEvent: vi.fn((cb) => {
        eventListeners.add(cb);
        return () => eventListeners.delete(cb);
      }),
      onResync: vi.fn(() => () => {}),
      getStatus: vi.fn(() => "connected" as const),
      onStatusChange: vi.fn(() => () => {}),
    };

    let resolveFirst!: (value: number) => void;
    vi.mocked(unreadMessageCount)
      .mockImplementationOnce(
        () =>
          new Promise<number>((resolve) => {
            resolveFirst = resolve;
          }),
      )
      .mockResolvedValueOnce(3);

    render(
      <SocialRealtimeContext.Provider value={mockRealtime}>
        <MessageUnreadBadge session={session} />
      </SocialRealtimeContext.Provider>,
    );

    expect(unreadMessageCount).toHaveBeenCalledTimes(1);

    // Hint arrives while initial unread count request is still in flight
    act(() => {
      for (const cb of eventListeners) {
        cb({
          v: 1,
          event_id: "e-msg-inflight",
          resource: "message",
          action: "created",
          id: "m2",
          conversation_id: "c1",
        });
      }
    });

    await act(async () => {
      resolveFirst(1);
    });

    expect(await screen.findByText("+3")).toBeInTheDocument();
    expect(unreadMessageCount).toHaveBeenCalledTimes(2);
  });
});
