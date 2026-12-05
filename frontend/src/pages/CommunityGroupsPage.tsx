import { useCallback, useMemo, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import {
  CommunitySignedOutView,
  CommunitySubNav,
} from "../components/CommunityNav";
import CommunityPageHeader from "../components/CommunityPageHeader";
import Navigation from "../components/Navigation";
import type { AuthSession } from "../lib/auth";
import {
  canLeaveGroup,
  roleLabel,
  socialErrorStatus,
  socialErrorText,
  type SocialGroup,
  type SocialPage,
} from "../lib/social";
import {
  useSocialLiveSync,
  type SocialChangedEvent,
  type SocialTarget,
} from "../realtime/SocialRealtimeContext";
import {
  createGroup,
  joinGroup,
  leaveGroup,
  listGroups,
  listMyGroups,
} from "../services/socialService";
import "./CommunityGroupsPage.css";

const PAGE_SIZE = 12;

function isAbortError(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === "AbortError") ||
    (error instanceof Error && error.name === "AbortError")
  );
}

function memberCountLabel(count: number): string {
  return count === 1 ? "1 member" : `${count} members`;
}

export default function CommunityGroupsPage({
  mine = false,
}: {
  mine?: boolean;
}) {
  const { session } = useAuth();
  if (!session) {
    return (
      <CommunitySignedOutView
        heading={mine ? "My groups" : "Community groups"}
      />
    );
  }
  return (
    <GroupsWorkspace
      key={`${mine ? "mine" : "all"}:${session.access_token}`}
      session={session}
      mine={mine}
    />
  );
}

function GroupsWorkspace({
  session,
  mine,
}: {
  session: AuthSession;
  mine: boolean;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const from = `${location.pathname}${location.search}`;

  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState("");
  const [submittedQuery, setSubmittedQuery] = useState("");
  const [reloadNonce, setReloadNonce] = useState(0);

  const [data, setData] = useState<SocialPage<SocialGroup> | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [loadErrorStatus, setLoadErrorStatus] = useState<number | null>(null);

  const [actionError, setActionError] = useState("");
  const [actionErrorStatus, setActionErrorStatus] = useState<number | null>(
    null,
  );
  const [pendingGroupIds, setPendingGroupIds] = useState<string[]>([]);

  const [createOpen, setCreateOpen] = useState(false);
  const [createName, setCreateName] = useState("");
  const [createDescription, setCreateDescription] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");
  const [createErrorStatus, setCreateErrorStatus] = useState<number | null>(
    null,
  );

  const targets = useMemo<SocialTarget[]>(() => [{ kind: "feed" }], []);

  const matchesEvent = useCallback(
    (event: SocialChangedEvent) =>
      event.resource === "group" || event.resource === "membership",
    [],
  );

  const handleRefresh = useCallback(
    async (
      reason: "initial" | "event" | "resync" | "reconnect" | "focus" | "poll",
      signal: AbortSignal,
    ) => {
      if (reason === "initial") {
        setLoading(true);
        setLoadError("");
        setLoadErrorStatus(null);
      }
      try {
        const fetcher = mine ? listMyGroups : listGroups;
        const result = await fetcher(
          session,
          { page, page_size: PAGE_SIZE, q: submittedQuery },
          signal,
        );
        if (signal.aborted) return;
        setData(result);
        setLoadError("");
        setLoadErrorStatus(null);
        setLoading(false);
        if (result.items.length === 0 && result.total > 0 && page > 1) {
          const maxPage = Math.max(
            1,
            Math.ceil(result.total / result.page_size),
          );
          if (maxPage < page) {
            setPage(maxPage);
          }
        }
      } catch (err) {
        if (signal.aborted || isAbortError(err)) return;
        setLoadError(socialErrorText(err, "Could not load groups."));
        setLoadErrorStatus(socialErrorStatus(err));
        setLoading(false);
      }
    },
    [mine, page, session, submittedQuery],
  );

  useSocialLiveSync({
    enabled: Boolean(session),
    targets,
    refreshKey: `${mine ? "mine" : "all"}:${page}:${submittedQuery}:${reloadNonce}`,
    matchesEvent,
    onRefresh: handleRefresh,
  });

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = searchInput.trim();
    setSubmittedQuery(trimmed);
    setPage(1);
  }

  function handleClearSearch() {
    setSearchInput("");
    setSubmittedQuery("");
    setPage(1);
  }

  function handleRetry() {
    setReloadNonce((value) => value + 1);
  }

  async function handleCreateSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (creating) return;
    const trimmed = createName.trim();
    if (!trimmed) {
      setCreateError("Group name is required.");
      setCreateErrorStatus(null);
      return;
    }
    setCreating(true);
    setCreateError("");
    setCreateErrorStatus(null);
    try {
      const created = await createGroup(session, {
        name: trimmed,
        description: createDescription.trim() || null,
      });
      navigate(`/community/groups/${created.id}`);
    } catch (err) {
      setCreateError(socialErrorText(err, "Could not create group."));
      setCreateErrorStatus(socialErrorStatus(err));
    } finally {
      setCreating(false);
    }
  }

  async function handleJoin(groupId: string) {
    if (pendingGroupIds.includes(groupId)) return;
    setPendingGroupIds((prev) => [...prev, groupId]);
    setActionError("");
    setActionErrorStatus(null);
    try {
      const membership = await joinGroup(session, groupId);
      setData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          items: prev.items.map((item) =>
            item.id === groupId
              ? {
                  ...item,
                  my_role: membership.role,
                  member_count:
                    item.my_role === null
                      ? item.member_count + 1
                      : item.member_count,
                }
              : item,
          ),
        };
      });
    } catch (err) {
      setActionError(socialErrorText(err, "Could not join group."));
      setActionErrorStatus(socialErrorStatus(err));
    } finally {
      setPendingGroupIds((prev) => prev.filter((id) => id !== groupId));
    }
  }

  async function handleLeave(groupId: string) {
    if (pendingGroupIds.includes(groupId)) return;
    setPendingGroupIds((prev) => [...prev, groupId]);
    setActionError("");
    setActionErrorStatus(null);
    try {
      await leaveGroup(session, groupId);
      if (mine) {
        setData((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            total: Math.max(0, prev.total - 1),
            items: prev.items.filter((item) => item.id !== groupId),
          };
        });
        setReloadNonce((value) => value + 1);
      } else {
        setData((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            items: prev.items.map((item) =>
              item.id === groupId
                ? {
                    ...item,
                    my_role: null,
                    member_count: Math.max(0, item.member_count - 1),
                  }
                : item,
            ),
          };
        });
      }
    } catch (err) {
      setActionError(socialErrorText(err, "Could not leave group."));
      setActionErrorStatus(socialErrorStatus(err));
    } finally {
      setPendingGroupIds((prev) => prev.filter((id) => id !== groupId));
    }
  }

  const totalPages = data
    ? Math.max(1, Math.ceil(data.total / data.page_size))
    : 1;
  const heading = mine ? "My groups" : "Community groups";

  return (
    <div className="community-page">
      <Navigation />
      <main className="community-main">
        <CommunitySubNav />

        <CommunityPageHeader
          title={heading}
          subtitle={
            mine
              ? "Groups you own, manage, or participate in."
              : "Find local interest groups and neighbors."
          }
          action={
            <button
              type="button"
              className="community-btn community-btn--primary"
              aria-expanded={createOpen}
              onClick={() => {
                setCreateOpen((open) => !open);
                setCreateError("");
                setCreateErrorStatus(null);
              }}
            >
              {createOpen ? "Close form" : "Create group"}
            </button>
          }
        />

        {createOpen && (
          <section
            className="groups-create-panel"
            aria-label="Create a community group"
          >
            <h2>Create a new group</h2>
            <form onSubmit={(event) => void handleCreateSubmit(event)} noValidate>
              <div className="groups-create-panel__fields">
                <div className="groups-field">
                  <label htmlFor="create-group-name">Group name</label>
                  <input
                    id="create-group-name"
                    type="text"
                    required
                    value={createName}
                    onChange={(event) => setCreateName(event.target.value)}
                    disabled={creating}
                  />
                </div>
                <div className="groups-field">
                  <label htmlFor="create-group-description">
                    Description (optional)
                  </label>
                  <textarea
                    id="create-group-description"
                    value={createDescription}
                    onChange={(event) =>
                      setCreateDescription(event.target.value)
                    }
                    disabled={creating}
                  />
                </div>
              </div>
              {createError && (
                <div role="alert" className="community-alert groups-feedback">
                  <span>
                    {createErrorStatus === 401
                      ? "Your session has expired. Please sign in again."
                      : createError}
                  </span>
                  {createErrorStatus === 401 && (
                    <Link
                      className="community-btn"
                      to="/login"
                      state={{ from }}
                    >
                      Sign in
                    </Link>
                  )}
                </div>
              )}
              <div className="groups-form-actions">
                <button
                  type="submit"
                  className="community-btn community-btn--primary"
                  disabled={creating}
                >
                  {creating ? "Creating…" : "Save group"}
                </button>
                <button
                  type="button"
                  className="community-btn"
                  disabled={creating}
                  onClick={() => {
                    setCreateOpen(false);
                    setCreateError("");
                    setCreateErrorStatus(null);
                  }}
                >
                  Cancel
                </button>
              </div>
            </form>
          </section>
        )}

        <form
          className="groups-search"
          role="search"
          onSubmit={handleSearchSubmit}
        >
          <label htmlFor="group-search">Search groups</label>
          <div className="groups-search__row">
            <input
              id="group-search"
              type="search"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Filter by group name…"
            />
            <button type="submit" className="community-btn">
              Search
            </button>
            {submittedQuery && (
              <button
                type="button"
                className="community-btn"
                onClick={handleClearSearch}
              >
                Clear
              </button>
            )}
          </div>
        </form>

        {actionError && (
          <div role="alert" className="community-alert groups-feedback">
            <span>
              {actionErrorStatus === 401
                ? "Your session has expired. Please sign in again."
                : actionError}
            </span>
            {actionErrorStatus === 401 && (
              <Link className="community-btn" to="/login" state={{ from }}>
                Sign in
              </Link>
            )}
          </div>
        )}

        {loadError && (
          <div role="alert" className="community-alert groups-feedback">
            <span>
              {loadErrorStatus === 401
                ? "Your session has expired. Please sign in again."
                : loadError}
            </span>
            {loadErrorStatus === 401 ? (
              <Link className="community-btn" to="/login" state={{ from }}>
                Sign in
              </Link>
            ) : (
              <button
                type="button"
                className="community-btn"
                onClick={handleRetry}
              >
                Retry
              </button>
            )}
          </div>
        )}

        {loading && !data && !loadError && (
          <p role="status" className="groups-status">
            Loading groups…
          </p>
        )}

        {data && data.items.length === 0 && !loading && (
          <section className="community-empty">
            {submittedQuery ? (
              <>
                <p>No groups match “{submittedQuery}”.</p>
                <button
                  type="button"
                  className="community-btn"
                  onClick={handleClearSearch}
                >
                  Clear search
                </button>
              </>
            ) : mine ? (
              <>
                <p>You have not joined any groups yet.</p>
                <Link
                  className="community-btn community-btn--primary"
                  to="/community/groups"
                >
                  Browse all groups
                </Link>
              </>
            ) : (
              <p>
                No community groups yet. Create the first group to get started.
              </p>
            )}
          </section>
        )}

        {data && data.items.length > 0 && (
          <>
            <ul className="groups-grid">
              {data.items.map((group) => {
                const isPending = pendingGroupIds.includes(group.id);
                return (
                  <li key={group.id}>
                    <article className="group-card">
                      <div>
                        <div className="group-card__top">
                          <h2 className="group-card__title">
                            <Link to={`/community/groups/${group.id}`}>
                              {group.name}
                            </Link>
                          </h2>
                          {group.my_role !== null && (
                            <span className="community-role-badge">
                              {roleLabel(group.my_role)}
                            </span>
                          )}
                        </div>
                        {group.description && (
                          <p className="group-card__description">
                            {group.description}
                          </p>
                        )}
                      </div>

                      <div className="group-card__footer">
                        <span className="group-card__meta">
                          {memberCountLabel(group.member_count)}
                        </span>
                        {group.my_role === null ? (
                          <button
                            type="button"
                            className="community-btn community-btn--primary"
                            aria-label={`Join ${group.name}`}
                            disabled={isPending}
                            onClick={() => void handleJoin(group.id)}
                          >
                            {isPending ? "Joining…" : "Join"}
                          </button>
                        ) : canLeaveGroup(group.my_role) ? (
                          <button
                            type="button"
                            className="community-btn"
                            aria-label={`Leave ${group.name}`}
                            disabled={isPending}
                            onClick={() => void handleLeave(group.id)}
                          >
                            {isPending ? "Leaving…" : "Leave"}
                          </button>
                        ) : (
                          <span className="group-card__owner-note">
                            You own this group
                          </span>
                        )}
                      </div>
                    </article>
                  </li>
                );
              })}
            </ul>

            {data.total > data.page_size && (
              <nav
                className="groups-pagination"
                aria-label="Groups pagination"
              >
                <button
                  type="button"
                  className="community-btn"
                  disabled={page <= 1}
                  onClick={() => setPage((value) => Math.max(1, value - 1))}
                >
                  Previous
                </button>
                <span className="groups-pagination__info">
                  Page {page} of {totalPages} ({data.total} total)
                </span>
                <button
                  type="button"
                  className="community-btn"
                  disabled={page >= totalPages}
                  onClick={() =>
                    setPage((value) => Math.min(totalPages, value + 1))
                  }
                >
                  Next
                </button>
              </nav>
            )}
          </>
        )}
      </main>
    </div>
  );
}
