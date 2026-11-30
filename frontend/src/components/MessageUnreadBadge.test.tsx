import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AuthSession } from "../lib/auth";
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
});
