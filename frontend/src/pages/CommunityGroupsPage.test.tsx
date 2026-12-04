import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthContext, type AuthContextValue } from "../auth/AuthContext";
import type { AuthSession } from "../lib/auth";
import { SocialApiError, type SocialGroup } from "../lib/social";
import {
  SocialRealtimeContext,
  type SocialChangedEvent,
  type SocialRealtimeClient,
} from "../realtime/SocialRealtimeContext";
import * as socialService from "../services/socialService";
import CommunityGroupsPage from "./CommunityGroupsPage";

vi.mock("../services/messagingService", () => ({
  MESSAGE_READ_EVENT: "messages-read",
  unreadMessageCount: vi.fn().mockResolvedValue(0),
}));

vi.mock("../services/socialService", () => ({
  listGroups: vi.fn(),
  listMyGroups: vi.fn(),
  createGroup: vi.fn(),
  joinGroup: vi.fn(),
  leaveGroup: vi.fn(),
}));

const session: AuthSession = {
  user: {
    id: "u1",
    name: "Alice",
    email: "alice@example.com",
    created_at: "2026-01-01T00:00:00Z",
  },
  access_token: "token-1",
  token_type: "Bearer",
  expires_at: "2027-01-01T00:00:00Z",
};

const groupOpen: SocialGroup = {
  id: "g1",
  created_by: "u2",
  name: "Weekend Hikers",
  description: "Saturday morning trail walks.",
  created_at: "2026-10-01T10:00:00Z",
  updated_at: "2026-10-01T10:00:00Z",
  member_count: 5,
  my_role: null,
};

const groupMember: SocialGroup = {
  id: "g2",
  created_by: "u2",
  name: "Neighborhood Cooks",
  description: "Recipe swaps and potlucks.",
  created_at: "2026-10-02T10:00:00Z",
  updated_at: "2026-10-02T10:00:00Z",
  member_count: 1,
  my_role: "member",
};

const groupOwner: SocialGroup = {
  id: "g3",
  created_by: "u1",
  name: "Book Club",
  description: null,
  created_at: "2026-10-03T10:00:00Z",
  updated_at: "2026-10-03T10:00:00Z",
  member_count: 3,
  my_role: "owner",
};

function createMockRealtime() {
  const eventListeners = new Set<(event: SocialChangedEvent) => void>();
  const client: SocialRealtimeClient = {
    connect: vi.fn(),
    disconnect: vi.fn(),
    subscribe: vi.fn().mockResolvedValue(true),
    unsubscribe: vi.fn().mockResolvedValue(undefined),
    onEvent: (listener) => {
      eventListeners.add(listener);
      return () => eventListeners.delete(listener);
    },
    onResync: () => () => {},
    getStatus: () => "connected",
    onStatusChange: () => () => {},
  };
  const emitEvent = (event: SocialChangedEvent) => {
    for (const listener of eventListeners) {
      listener(event);
    }
  };
  return { client, emitEvent };
}

function renderGroupsPage({
  mine = false,
  signedIn = true,
  realtimeClient = null,
}: {
  mine?: boolean;
  signedIn?: boolean;
  realtimeClient?: SocialRealtimeClient | null;
} = {}) {
  const auth = {
    session: signedIn ? session : null,
    user: signedIn ? session.user : null,
    isAuthenticated: signedIn,
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    updateProfile: vi.fn(),
  } satisfies AuthContextValue;

  const initialPath = mine ? "/community/my-groups" : "/community/groups";

  return render(
    <AuthContext.Provider value={auth}>
      <SocialRealtimeContext.Provider value={realtimeClient}>
        <MemoryRouter initialEntries={[initialPath]}>
          <Routes>
            <Route
              path="/community/groups"
              element={<CommunityGroupsPage mine={false} />}
            />
            <Route
              path="/community/my-groups"
              element={<CommunityGroupsPage mine={true} />}
            />
            <Route
              path="/community/groups/:groupId"
              element={<h1>Group Detail Route</h1>}
            />
            <Route path="/login" element={<h1>Login Route</h1>} />
          </Routes>
        </MemoryRouter>
      </SocialRealtimeContext.Provider>
    </AuthContext.Provider>,
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(socialService.listGroups).mockResolvedValue({
    items: [groupOpen, groupMember, groupOwner],
    page: 1,
    page_size: 12,
    total: 3,
  });
  vi.mocked(socialService.listMyGroups).mockResolvedValue({
    items: [groupMember, groupOwner],
    page: 1,
    page_size: 12,
    total: 2,
  });
  vi.mocked(socialService.createGroup).mockResolvedValue({
    ...groupOwner,
    id: "g-new",
    name: "Board Gamers",
    description: "Weekly strategy games",
  });
  vi.mocked(socialService.joinGroup).mockResolvedValue({
    group_id: "g1",
    user_id: "u1",
    role: "member",
    joined_at: "2026-10-10T00:00:00Z",
  });
  vi.mocked(socialService.leaveGroup).mockResolvedValue(undefined);
});

describe("CommunityGroupsPage", () => {
  it("renders signed-out view without making API calls", () => {
    renderGroupsPage({ signedIn: false });
    expect(
      screen.getByRole("heading", { name: "Community groups" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/login",
    );
    expect(socialService.listGroups).not.toHaveBeenCalled();
    expect(socialService.listMyGroups).not.toHaveBeenCalled();
  });

  it("renders My groups signed-out heading without fetching", () => {
    renderGroupsPage({ mine: true, signedIn: false });
    expect(
      screen.getByRole("heading", { name: "My groups" }),
    ).toBeInTheDocument();
    expect(socialService.listMyGroups).not.toHaveBeenCalled();
  });

  it("loads and renders directory groups with links, counts, role badges, and actions", async () => {
    renderGroupsPage();

    const hikersLink = await screen.findByRole("link", {
      name: "Weekend Hikers",
    });
    expect(hikersLink).toHaveAttribute("href", "/community/groups/g1");
    expect(
      screen.getByText("Saturday morning trail walks."),
    ).toBeInTheDocument();
    expect(screen.getByText("5 members")).toBeInTheDocument();
    expect(screen.getByText("1 member")).toBeInTheDocument();
    expect(screen.getByText("3 members")).toBeInTheDocument();
    expect(screen.getByText("Member")).toBeInTheDocument();
    expect(screen.getByText("Owner")).toBeInTheDocument();
    expect(screen.getByText("You own this group")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Join Weekend Hikers" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Leave Neighborhood Cooks" })).toBeInTheDocument();
    expect(socialService.listGroups).toHaveBeenCalledWith(
      session,
      { page: 1, page_size: 12, q: "" },
      expect.any(AbortSignal),
    );
  });

  it("searches groups, resets to page 1, and clears the active query", async () => {
    const user = userEvent.setup();
    vi.mocked(socialService.listGroups)
      .mockResolvedValueOnce({
        items: [groupOpen],
        page: 1,
        page_size: 12,
        total: 25,
      })
      .mockResolvedValueOnce({
        items: [groupMember],
        page: 2,
        page_size: 12,
        total: 25,
      })
      .mockResolvedValueOnce({
        items: [],
        page: 1,
        page_size: 12,
        total: 0,
      })
      .mockResolvedValueOnce({
        items: [groupOpen],
        page: 1,
        page_size: 12,
        total: 1,
      });

    renderGroupsPage();
    await screen.findByRole("link", { name: "Weekend Hikers" });
    expect(screen.getByText(/Page 1 of 3/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Next" }));
    await screen.findByRole("link", { name: "Neighborhood Cooks" });
    expect(socialService.listGroups).toHaveBeenLastCalledWith(
      session,
      { page: 2, page_size: 12, q: "" },
      expect.any(AbortSignal),
    );

    const searchInput = screen.getByLabelText("Search groups");
    await user.type(searchInput, "chess");
    await user.click(screen.getByRole("button", { name: "Search" }));

    expect(await screen.findByText(/No groups match/)).toBeInTheDocument();
    expect(socialService.listGroups).toHaveBeenLastCalledWith(
      session,
      { page: 1, page_size: 12, q: "chess" },
      expect.any(AbortSignal),
    );

    await user.click(screen.getByRole("button", { name: "Clear" }));
    await screen.findByRole("link", { name: "Weekend Hikers" });
    expect(searchInput).toHaveValue("");
    expect(socialService.listGroups).toHaveBeenLastCalledWith(
      session,
      { page: 1, page_size: 12, q: "" },
      expect.any(AbortSignal),
    );
  });

  it("creates a group and navigates to the new group detail page", async () => {
    const user = userEvent.setup();
    renderGroupsPage();
    await screen.findByRole("link", { name: "Weekend Hikers" });

    await user.click(screen.getByRole("button", { name: "Create group" }));
    await user.click(screen.getByRole("button", { name: "Save group" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Group name is required.",
    );
    expect(socialService.createGroup).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText("Group name"), "  Board Gamers  ");
    await user.type(
      screen.getByLabelText("Description (optional)"),
      "  Weekly strategy games ",
    );
    await user.click(screen.getByRole("button", { name: "Save group" }));

    expect(
      await screen.findByRole("heading", { name: "Group Detail Route" }),
    ).toBeInTheDocument();
    expect(socialService.createGroup).toHaveBeenCalledWith(session, {
      name: "Board Gamers",
      description: "Weekly strategy games",
    });
  });

  it("joins and leaves groups and surfaces 409 / 403 errors in alerts", async () => {
    const user = userEvent.setup();
    renderGroupsPage();
    await screen.findByRole("link", { name: "Weekend Hikers" });

    await user.click(screen.getByRole("button", { name: "Join Weekend Hikers" }));
    await waitFor(() =>
      expect(socialService.joinGroup).toHaveBeenCalledWith(session, "g1"),
    );
    expect(screen.getByText("6 members")).toBeInTheDocument();

    vi.mocked(socialService.leaveGroup).mockRejectedValueOnce(
      new SocialApiError("Transfer ownership before leaving.", 409, "conflict"),
    );
    const leaveButtons = screen.getAllByRole("button", { name: /^Leave / });
    await user.click(leaveButtons[0]);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Transfer ownership before leaving.",
    );
  });

  it("renders My groups mode, leaves a group, and shows empty state", async () => {
    const user = userEvent.setup();
    vi.mocked(socialService.listMyGroups)
      .mockResolvedValueOnce({
        items: [groupMember],
        page: 1,
        page_size: 12,
        total: 1,
      })
      .mockResolvedValueOnce({
        items: [],
        page: 1,
        page_size: 12,
        total: 0,
      });

    renderGroupsPage({ mine: true });
    expect(
      screen.getByRole("heading", { name: "My groups" }),
    ).toBeInTheDocument();
    await screen.findByRole("link", { name: "Neighborhood Cooks" });
    expect(socialService.listMyGroups).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "Leave Neighborhood Cooks" }));
    await waitFor(() =>
      expect(socialService.leaveGroup).toHaveBeenCalledWith(session, "g2"),
    );
    expect(
      await screen.findByText("You have not joined any groups yet."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Browse all groups" }),
    ).toHaveAttribute("href", "/community/groups");
  });

  it("shows session expired link on 401 load error", async () => {
    vi.mocked(socialService.listGroups).mockRejectedValueOnce(
      new SocialApiError("Unauthorized", 401, "auth"),
    );

    renderGroupsPage();
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Your session has expired");
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/login",
    );
  });

  it("shows Retry button on non-401 load errors and reloads when clicked", async () => {
    const user = userEvent.setup();
    vi.mocked(socialService.listGroups)
      .mockRejectedValueOnce(new SocialApiError("Service busy", 503, "busy"))
      .mockResolvedValueOnce({
        items: [groupOpen],
        page: 1,
        page_size: 12,
        total: 1,
      });

    renderGroupsPage();
    expect(await screen.findByRole("alert")).toHaveTextContent("Service busy");
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(
      await screen.findByRole("link", { name: "Weekend Hikers" }),
    ).toBeInTheDocument();
  });

  it("surfaces 403/404 errors when creating a group fails", async () => {
    const user = userEvent.setup();
    vi.mocked(socialService.createGroup).mockRejectedValueOnce(
      new SocialApiError("You do not have permission to do this.", 403, "forbidden"),
    );

    renderGroupsPage();
    await screen.findByRole("link", { name: "Weekend Hikers" });
    await user.click(screen.getByRole("button", { name: "Create group" }));
    await user.type(screen.getByLabelText("Group name"), "Restricted Group");
    await user.click(screen.getByRole("button", { name: "Save group" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "You do not have permission to do this.",
    );
  });

  it("refreshes when a realtime group or membership event arrives", async () => {
    const realtime = createMockRealtime();
    vi.mocked(socialService.listGroups)
      .mockResolvedValueOnce({
        items: [groupOpen],
        page: 1,
        page_size: 12,
        total: 1,
      })
      .mockResolvedValueOnce({
        items: [groupOpen, groupOwner],
        page: 1,
        page_size: 12,
        total: 2,
      });

    renderGroupsPage({ realtimeClient: realtime.client });
    await screen.findByRole("link", { name: "Weekend Hikers" });
    expect(realtime.client.subscribe).toHaveBeenCalledWith({ kind: "feed" });

    act(() => {
      realtime.emitEvent({
        v: 1,
        event_id: "e1",
        resource: "group",
        action: "created",
        id: "g3",
      });
    });

    expect(
      await screen.findByRole("link", { name: "Book Club" }),
    ).toBeInTheDocument();
  });
});
