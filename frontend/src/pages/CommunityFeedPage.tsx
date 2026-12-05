import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import CommunityConfirmDialog from "../components/CommunityConfirmDialog";
import { CommunitySignedOutView, CommunitySubNav } from "../components/CommunityNav";
import CommunityPostCard from "../components/CommunityPostCard";
import FeedCardSkeleton from "../components/FeedCardSkeleton";
import JoinedGroupsRail from "../components/JoinedGroupsRail";
import Navigation from "../components/Navigation";
import PostComposerModal, { PostComposerTrigger } from "../components/PostComposerModal";
import type { ReactionUpdate } from "../components/ReactionBar";
import {
  socialErrorStatus,
  socialErrorText,
  type PostImage,
  type SocialComment,
  type SocialGroup,
  type SocialPost,
} from "../lib/social";
import {
  useSocialLiveSync,
  type SocialChangedEvent,
  type SocialTarget,
} from "../realtime/SocialRealtimeContext";
import {
  deletePost,
  listGeneralPosts,
  listMyGroups,
  listMyPosts,
} from "../services/socialService";
import "./CommunityFeedPage.css";

const PAGE_SIZE = 20;
const FEED_TARGETS: readonly SocialTarget[] = [{ kind: "feed" }];

type FeedState = {
  mode: boolean;
  loaded: boolean;
  posts: SocialPost[];
  nextCursor: string | null;
  error: string;
  errorStatus: number | null;
};

type ErrorBannerState = {
  message: string;
  status: number | null;
};

function mergeUniquePosts(existing: SocialPost[], incoming: SocialPost[]): SocialPost[] {
  const seen = new Set(existing.map((item) => item.id));
  const merged = [...existing];
  for (const item of incoming) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      merged.push(item);
    }
  }
  return merged;
}

function prependUniquePost(existing: SocialPost[], created: SocialPost): SocialPost[] {
  return [created, ...existing.filter((item) => item.id !== created.id)];
}

function mergeHeadPosts(
  previous: SocialPost[],
  headItems: SocialPost[],
  headNextCursor: string | null,
  hasLoadedOlder: boolean,
): { posts: SocialPost[]; keptOlder: boolean } {
  if (!hasLoadedOlder || headNextCursor === null || headItems.length === 0) {
    return { posts: headItems, keptOlder: false };
  }
  const previousIds = new Set(previous.map((item) => item.id));
  const overlapsPrevious = headItems.some((item) => previousIds.has(item.id));
  if (!overlapsPrevious) {
    // Disjoint head (> PAGE_SIZE new posts arrived): resume pagination from headNextCursor
    // so intervening posts are not permanently skipped.
    return { posts: headItems, keptOlder: false };
  }
  const headIds = new Set(headItems.map((item) => item.id));
  const oldestHead = headItems[headItems.length - 1]!;
  const oldestTime = Date.parse(oldestHead.created_at);
  const preservedOlder = previous.filter((item) => {
    if (headIds.has(item.id)) return false;
    const itemTime = Date.parse(item.created_at);
    if (Number.isFinite(itemTime) && Number.isFinite(oldestTime)) {
      if (itemTime < oldestTime) return true;
      if (itemTime === oldestTime && item.id < oldestHead.id) return true;
      return false;
    }
    return item.created_at < oldestHead.created_at;
  });
  if (preservedOlder.length === 0) {
    return { posts: headItems, keptOlder: false };
  }
  return { posts: [...headItems, ...preservedOlder], keptOlder: true };
}

function updateExistingPostsInPlace(
  previous: SocialPost[],
  headItems: SocialPost[],
  pruneDeletedInHeadWindow: boolean,
  headNextCursor: string | null,
): SocialPost[] {
  const byId = new Map(headItems.map((item) => [item.id, item]));
  const oldestHead = headItems[headItems.length - 1];
  const oldestTime = oldestHead ? Date.parse(oldestHead.created_at) : NaN;

  return previous
    .filter((item) => {
      if (!pruneDeletedInHeadWindow || byId.has(item.id)) return true;
      if (headNextCursor === null) return false;
      if (!oldestHead) return true;
      const itemTime = Date.parse(item.created_at);
      if (Number.isFinite(itemTime) && Number.isFinite(oldestTime)) {
        // Keep older tail items below the fetched head window.
        return itemTime < oldestTime || (itemTime === oldestTime && item.id < oldestHead.id);
      }
      return item.created_at < oldestHead.created_at;
    })
    .map((item) => {
      const fresh = byId.get(item.id);
      if (!fresh) return item;
      return {
        ...fresh,
        preview_comments: fresh.preview_comments ?? item.preview_comments,
      };
    });
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export default function CommunityFeedPage({ mine = false }: { mine?: boolean }) {
  const { session, user } = useAuth();
  const location = useLocation();
  const loginFrom = `${location.pathname}${location.search}`;
  const hasLoadedOlderRef = useRef(false);
  const loadOlderGenRef = useRef(0);
  const feedListRef = useRef<HTMLDivElement | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const topRef = useRef<HTMLDivElement | null>(null);

  const [feed, setFeed] = useState<FeedState>({
    mode: mine,
    loaded: false,
    posts: [],
    nextCursor: null,
    error: "",
    errorStatus: null,
  });
  const [retrying, setRetrying] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState<ErrorBannerState | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [statusNotice, setStatusNotice] = useState("");
  const [liveAnnouncement, setLiveAnnouncement] = useState("");
  const [deletingPost, setDeletingPost] = useState<SocialPost | null>(null);
  const [pendingNewPostIds, setPendingNewPostIds] = useState<string[]>([]);
  const [loadingNewPosts, setLoadingNewPosts] = useState(false);
  const [newPostsError, setNewPostsError] = useState<ErrorBannerState | null>(null);
  const [joinedGroups, setJoinedGroups] = useState<SocialGroup[]>([]);
  const [myGroupIds, setMyGroupIds] = useState<Set<string>>(() => new Set());

  const postsRef = useRef<SocialPost[]>([]);
  const pendingNewPostIdsRef = useRef<string[]>([]);

  useEffect(() => {
    postsRef.current = feed.mode === mine ? feed.posts : [];
  }, [feed.mode, feed.posts, mine]);

  useEffect(() => {
    pendingNewPostIdsRef.current = pendingNewPostIds;
  }, [pendingNewPostIds]);

  // Reset mode-scoped UI state when switching between General feed and My posts.
  useEffect(() => {
    setPendingNewPostIds([]);
    setNewPostsError(null);
    setLoadMoreError(null);
    setComposerOpen(false);
    setStatusNotice("");
  }, [mine]);

  // Load joined groups for the desktop right rail (General feed) and group-comment eligibility (My posts).
  useEffect(() => {
    if (!session || typeof listMyGroups !== "function") {
      setJoinedGroups([]);
      setMyGroupIds(new Set());
      return;
    }
    const controller = new AbortController();
    const pageSize = mine ? 100 : 6;
    void listMyGroups(session, { page: 1, page_size: pageSize }, controller.signal)
      .then((page) => {
        if (!controller.signal.aborted && page && Array.isArray(page.items)) {
          setJoinedGroups(mine ? [] : page.items);
          setMyGroupIds(new Set(page.items.map((g) => g.id)));
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setJoinedGroups([]);
          setMyGroupIds(new Set());
        }
      });
    return () => {
      controller.abort();
    };
  }, [session, mine]);

  const fetchHead = useCallback(
    async (
      signal?: AbortSignal,
      reason:
        | "initial"
        | "event"
        | "resync"
        | "reconnect"
        | "focus"
        | "poll" = "initial",
    ) => {
      if (!session) return;
      const isInitial = reason === "initial";
      const isResyncOrReconnect = reason === "resync" || reason === "reconnect";
      try {
        const page = mine
          ? await listMyPosts(session, { limit: PAGE_SIZE }, signal)
          : await listGeneralPosts(session, { limit: PAGE_SIZE }, signal);
        if (signal?.aborted) return;

        // On background refreshes in General feed (when posts are already on screen),
        // stage unseen posts into the "N new posts" pill instead of jumping the list
        // or discarding the loaded tail/cursor.
        if (!mine && !isInitial && postsRef.current.length > 0) {
          const existingIds = new Set(postsRef.current.map((item) => item.id));
          const unseenIds = page.items
            .filter((item) => !existingIds.has(item.id))
            .map((item) => item.id);
          if (unseenIds.length > 0) {
            setPendingNewPostIds((prev) => {
              const seen = new Set(prev);
              const merged = [...prev];
              for (const id of unseenIds) {
                if (!seen.has(id)) {
                  seen.add(id);
                  merged.push(id);
                }
              }
              return merged;
            });
          }
          setFeed((prev) => {
            if (prev.mode !== mine) return prev;
            return {
              ...prev,
              loaded: true,
              posts: updateExistingPostsInPlace(
                prev.posts,
                page.items,
                isResyncOrReconnect,
                page.next_cursor,
              ),
              error: "",
              errorStatus: null,
            };
          });
          setLoadMoreError(null);
          return;
        }

        loadOlderGenRef.current += 1;
        if (isInitial || (mine && isResyncOrReconnect)) {
          hasLoadedOlderRef.current = false;
        }
        setFeed((prev) => {
          const sameMode = prev.mode === mine;
          const merged =
            sameMode && !isInitial && !(mine && isResyncOrReconnect)
              ? mergeHeadPosts(
                  prev.posts,
                  page.items,
                  page.next_cursor,
                  hasLoadedOlderRef.current,
                )
              : { posts: page.items, keptOlder: false };
          return {
            mode: mine,
            loaded: true,
            posts: merged.posts,
            nextCursor: merged.keptOlder ? prev.nextCursor : page.next_cursor,
            error: "",
            errorStatus: null,
          };
        });
        if (isInitial) {
          setPendingNewPostIds([]);
          setNewPostsError(null);
        }
        setLoadMoreError(null);
      } catch (err) {
        if (signal?.aborted) return;
        setFeed((prev) => ({
          mode: mine,
          loaded: true,
          posts: prev.mode === mine ? prev.posts : [],
          nextCursor: prev.mode === mine ? prev.nextCursor : null,
          error: socialErrorText(err, "Unable to load posts."),
          errorStatus: socialErrorStatus(err),
        }));
      }
    },
    [session, mine],
  );

  const matchesEvent = useCallback(
    (event: SocialChangedEvent): boolean => {
      if (mine) {
        return (
          event.resource === "post" ||
          event.resource === "comment" ||
          (event.resource === "group" && event.action === "deleted")
        );
      }
      return (
        (event.resource === "post" || event.resource === "comment") &&
        (event.group_id === null || event.group_id === undefined)
      );
    },
    [mine],
  );

  const handleRealtimeEvent = useCallback(
    (event: SocialChangedEvent): boolean | void => {
      if (event.resource === "post" && event.action === "deleted") {
        setFeed((prev) =>
          prev.mode === mine
            ? { ...prev, posts: prev.posts.filter((item) => item.id !== event.id) }
            : prev,
        );
        setPendingNewPostIds((prev) => prev.filter((id) => id !== event.id));
        return false;
      }

      if (!mine && event.resource === "post" && event.action === "created") {
        const alreadyInFeed = postsRef.current.some((item) => item.id === event.id);
        if (!alreadyInFeed) {
          setPendingNewPostIds((prev) =>
            prev.includes(event.id) ? prev : [...prev, event.id],
          );
        }
        return false;
      }

      return true;
    },
    [mine],
  );

  const handleLiveRefresh = useCallback(
    async (
      reason: "initial" | "event" | "resync" | "reconnect" | "focus" | "poll",
      signal: AbortSignal,
    ) => {
      await fetchHead(signal, reason);
    },
    [fetchHead],
  );

  useSocialLiveSync({
    enabled: Boolean(session),
    targets: FEED_TARGETS,
    refreshKey: mine ? "mine" : "general",
    matchesEvent,
    onEvent: handleRealtimeEvent,
    onRefresh: handleLiveRefresh,
  });

  const isModeMismatch = feed.mode !== mine;
  const isInitialLoading = !feed.loaded || isModeMismatch || retrying;
  const posts = isModeMismatch ? [] : feed.posts;
  const nextCursor = isModeMismatch ? null : feed.nextCursor;
  const loadError = isModeMismatch ? "" : feed.error;
  const loadErrorStatus = isModeMismatch ? null : feed.errorStatus;

  const handleLoadOlder = useCallback(
    async (focusFirstNew = false) => {
      if (!session || !nextCursor || loadingMore) return;
      const gen = loadOlderGenRef.current;
      const previousCount = postsRef.current.length;
      setLoadingMore(true);
      setLoadMoreError(null);
      try {
        const page = mine
          ? await listMyPosts(session, { before: nextCursor, limit: PAGE_SIZE })
          : await listGeneralPosts(session, { before: nextCursor, limit: PAGE_SIZE });
        if (gen !== loadOlderGenRef.current) return;
        hasLoadedOlderRef.current = true;
        const existingIds = new Set(postsRef.current.map((item) => item.id));
        const addedCount = page.items.filter((item) => !existingIds.has(item.id)).length;
        setFeed((prev) => {
          if (prev.mode !== mine) return prev;
          return {
            ...prev,
            posts: mergeUniquePosts(prev.posts, page.items),
            nextCursor: page.next_cursor,
          };
        });
        if (addedCount > 0) {
          setLiveAnnouncement(
            addedCount === 1 ? "1 more post loaded." : `${addedCount} more posts loaded.`,
          );
          if (focusFirstNew) {
            window.requestAnimationFrame(() => {
              const articles = feedListRef.current?.querySelectorAll<HTMLElement>(
                'article[role="article"]',
              );
              articles?.[previousCount]?.focus();
            });
          }
        }
      } catch (err) {
        if (gen !== loadOlderGenRef.current) return;
        setLoadMoreError({
          message: socialErrorText(err, "Could not load older posts."),
          status: socialErrorStatus(err),
        });
      } finally {
        setLoadingMore(false);
      }
    },
    [session, nextCursor, loadingMore, mine],
  );

  // Auto-load older posts ~400px before reaching the end of the feed.
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (
      !sentinel ||
      nextCursor === null ||
      isInitialLoading ||
      loadingMore ||
      loadMoreError !== null ||
      typeof IntersectionObserver === "undefined"
    ) {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (document.visibilityState === "hidden") return;
        if (entries.some((entry) => entry.isIntersecting)) {
          void handleLoadOlder(false);
        }
      },
      { rootMargin: "400px 0px" },
    );

    observer.observe(sentinel);
    return () => {
      observer.disconnect();
    };
  }, [nextCursor, isInitialLoading, loadingMore, loadMoreError, handleLoadOlder]);

  if (!session) {
    return (
      <CommunitySignedOutView
        heading={mine ? "My posts" : "Community feed"}
      />
    );
  }

  async function handleRetry() {
    setRetrying(true);
    setFeed((prev) => ({ ...prev, error: "", errorStatus: null }));
    try {
      await fetchHead();
    } finally {
      setRetrying(false);
    }
  }

  async function handleApplyNewPosts() {
    if (!session || loadingNewPosts) return;
    const acknowledged = new Set(pendingNewPostIdsRef.current);
    setLoadingNewPosts(true);
    setNewPostsError(null);
    try {
      const page = await listGeneralPosts(session, { limit: PAGE_SIZE });
      loadOlderGenRef.current += 1;
      const fetchedIds = new Set(page.items.map((item) => item.id));
      setFeed((prev) => {
        if (prev.mode !== mine) return prev;
        const merged = mergeHeadPosts(
          prev.posts,
          page.items,
          page.next_cursor,
          hasLoadedOlderRef.current,
        );
        if (!merged.keptOlder) {
          hasLoadedOlderRef.current = false;
        }
        return {
          ...prev,
          loaded: true,
          posts: merged.posts,
          nextCursor: merged.keptOlder ? prev.nextCursor : page.next_cursor,
          error: "",
          errorStatus: null,
        };
      });
      setPendingNewPostIds((prev) =>
        prev.filter((id) => !acknowledged.has(id) && !fetchedIds.has(id)),
      );
      setLiveAnnouncement("Feed updated with new posts.");
      topRef.current?.scrollIntoView?.({
        behavior: prefersReducedMotion() ? "auto" : "smooth",
        block: "start",
      });
    } catch (err) {
      setNewPostsError({
        message: socialErrorText(err, "Could not load new posts."),
        status: socialErrorStatus(err),
      });
    } finally {
      setLoadingNewPosts(false);
    }
  }

  function handlePostCreated(created: SocialPost) {
    setFeed((prev) => ({
      mode: mine,
      loaded: true,
      posts: prependUniquePost(prev.mode === mine ? prev.posts : [], created),
      nextCursor: prev.mode === mine ? prev.nextCursor : null,
      error: "",
      errorStatus: null,
    }));
    setPendingNewPostIds((prev) => prev.filter((id) => id !== created.id));
  }

  function handlePostUpdated(updated: SocialPost) {
    setFeed((prev) => {
      if (prev.mode !== mine) return prev;
      return {
        ...prev,
        posts: prev.posts.map((item) =>
          item.id === updated.id
            ? {
                ...updated,
                preview_comments: updated.preview_comments ?? item.preview_comments,
              }
            : item,
        ),
      };
    });
  }

  function updatePostReactionsInFeed(postId: string, next: ReactionUpdate) {
    setFeed((prev) => {
      if (prev.mode !== mine) return prev;
      return {
        ...prev,
        posts: prev.posts.map((item) =>
          item.id === postId
            ? {
                ...item,
                reactions: next.reactions,
                my_reaction: next.my_reaction,
              }
            : item,
        ),
      };
    });
  }

  function appendImageToPostInFeed(postId: string, uploaded: PostImage) {
    setFeed((prev) => {
      if (prev.mode !== mine) return prev;
      return {
        ...prev,
        posts: prev.posts.map((item) => {
          if (item.id !== postId) return item;
          const nextImages = [
            ...item.images.filter((img) => img.id !== uploaded.id),
            uploaded,
          ].sort((a, b) => a.display_order - b.display_order);
          return { ...item, images: nextImages };
        }),
      };
    });
  }

  function updatePostImagesInFeed(postId: string, nextImages: PostImage[]) {
    setFeed((prev) => {
      if (prev.mode !== mine) return prev;
      return {
        ...prev,
        posts: prev.posts.map((item) =>
          item.id === postId ? { ...item, images: nextImages } : item,
        ),
      };
    });
  }

  function handleCommentCreated(postId: string, comment: SocialComment) {
    setFeed((prev) => {
      if (prev.mode !== mine) return prev;
      return {
        ...prev,
        posts: prev.posts.map((item) => {
          if (item.id !== postId) return item;
          const existingPreviews = item.preview_comments ?? [];
          const alreadySeen = existingPreviews.some((c) => c.id === comment.id);
          const nextPreviews = alreadySeen
            ? existingPreviews
            : [...existingPreviews, comment].slice(-2);
          return {
            ...item,
            comment_count: alreadySeen ? item.comment_count : item.comment_count + 1,
            preview_comments: nextPreviews,
          };
        }),
      };
    });
  }

  async function confirmDeletePost() {
    if (!session || !deletingPost) return;
    const targetId = deletingPost.id;
    try {
      await deletePost(session, targetId);
    } catch (err) {
      if (socialErrorStatus(err) !== 404) throw err;
    }
    setFeed((prev) => {
      if (prev.mode !== mine) return prev;
      return {
        ...prev,
        posts: prev.posts.filter((item) => item.id !== targetId),
      };
    });
    setStatusNotice("Post deleted.");
  }

  function handleFeedKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "PageDown" && event.key !== "PageUp") return;
    const target = event.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.tagName === "SELECT")
    ) {
      return;
    }
    const articles = Array.from(
      feedListRef.current?.querySelectorAll<HTMLElement>('article[role="article"]') ?? [],
    );
    if (articles.length === 0) return;
    const currentArticle = target?.closest<HTMLElement>('article[role="article"]');
    const currentIndex = currentArticle ? articles.indexOf(currentArticle) : -1;
    if (currentIndex === -1) return;

    const nextIndex =
      event.key === "PageDown"
        ? Math.min(articles.length - 1, currentIndex + 1)
        : Math.max(0, currentIndex - 1);
    if (nextIndex !== currentIndex) {
      event.preventDefault();
      articles[nextIndex]?.focus();
    }
  }

  const showRightRail = !mine && joinedGroups.length > 0;
  const currentAuthorName = user?.name ?? session.user.name;

  return (
    <div className="community-page">
      <Navigation />
      <main className="community-main community-feed">
        <div
          className={`community-feed__shell${showRightRail ? " community-feed__shell--with-rail" : ""}`}
        >
          <div className="community-feed__column" ref={topRef}>
            <CommunitySubNav />

            <header className="community-feed__header">
              <h1>{mine ? "My posts" : "Community feed"}</h1>
              {mine && (
                <p className="community-feed__subtitle">
                  Posts you have shared in the general feed and across your groups.
                </p>
              )}
            </header>

            {!mine && (
              <PostComposerTrigger
                userName={currentAuthorName}
                onOpen={() => {
                  setStatusNotice("");
                  setComposerOpen(true);
                }}
              />
            )}

            {!mine && pendingNewPostIds.length > 0 && (
              <div className="community-feed__new-posts-wrap">
                <button
                  type="button"
                  className="community-feed__new-posts-pill"
                  disabled={loadingNewPosts}
                  onClick={() => void handleApplyNewPosts()}
                >
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                    focusable="false"
                  >
                    <line x1="12" y1="19" x2="12" y2="5" />
                    <polyline points="5 12 12 5 19 12" />
                  </svg>
                  <span>
                    {loadingNewPosts
                      ? "Loading new posts…"
                      : pendingNewPostIds.length === 1
                        ? "1 new post"
                        : `${pendingNewPostIds.length} new posts`}
                  </span>
                </button>
              </div>
            )}

            {newPostsError && (
              <div className="community-alert" role="alert">
                <span>
                  {newPostsError.status === 401
                    ? "Your session has expired. Please sign in again."
                    : newPostsError.message}
                </span>
                {newPostsError.status === 401 ? (
                  <Link className="community-btn" to="/login" state={{ from: loginFrom }}>
                    Sign in
                  </Link>
                ) : (
                  <button
                    type="button"
                    className="community-btn"
                    onClick={() => void handleApplyNewPosts()}
                  >
                    Retry
                  </button>
                )}
              </div>
            )}

            {statusNotice && (
              <p className="community-notice" role="status">
                {statusNotice}
              </p>
            )}

            {loadError && (
              <div className="community-alert" role="alert">
                <span>
                  {loadErrorStatus === 401
                    ? "Your session has expired. Please sign in again."
                    : loadError}
                </span>
                {loadErrorStatus === 401 ? (
                  <Link className="community-btn" to="/login" state={{ from: loginFrom }}>
                    Sign in
                  </Link>
                ) : (
                  <button
                    type="button"
                    className="community-btn"
                    onClick={() => void handleRetry()}
                  >
                    Retry
                  </button>
                )}
              </div>
            )}

            {isInitialLoading && (
              <div aria-busy="true">
                <p className="visually-hidden" role="status">
                  Loading posts…
                </p>
                <FeedCardSkeleton count={3} />
              </div>
            )}

            {!isInitialLoading && !loadError && posts.length === 0 && (
              <div className="community-empty">
                <p>
                  {mine
                    ? "You have not published any posts yet."
                    : "No posts in the general feed yet."}
                </p>
                {mine && (
                  <Link className="community-btn community-btn--primary" to="/community">
                    Go to general feed
                  </Link>
                )}
              </div>
            )}

            {posts.length > 0 && (
              <div
                ref={feedListRef}
                className="community-feed__list"
                role="feed"
                aria-label={mine ? "Your posts" : "Community posts"}
                aria-busy={isInitialLoading || loadingMore}
                onKeyDown={handleFeedKeyDown}
              >
                {posts.map((post, index) => (
                  <CommunityPostCard
                    key={post.id}
                    session={session}
                    user={user}
                    post={post}
                    loginFrom={loginFrom}
                    posInSet={index + 1}
                    setSize={nextCursor === null ? posts.length : -1}
                    showOriginBadge={mine}
                    canComment={
                      !mine || post.group_id === null || myGroupIds.has(post.group_id)
                    }
                    onPostUpdated={handlePostUpdated}
                    onPostReactionsChange={updatePostReactionsInFeed}
                    onPostImagesChange={updatePostImagesInFeed}
                    onRequestDeletePost={setDeletingPost}
                    onCommentCreated={handleCommentCreated}
                    onStatusNotice={setStatusNotice}
                  />
                ))}
              </div>
            )}

            {loadingMore && <FeedCardSkeleton count={2} />}

            {loadMoreError && (
              <div className="community-alert" role="alert">
                <span>
                  {loadMoreError.status === 401
                    ? "Your session has expired. Please sign in again."
                    : loadMoreError.message}
                </span>
                {loadMoreError.status === 401 ? (
                  <Link className="community-btn" to="/login" state={{ from: loginFrom }}>
                    Sign in
                  </Link>
                ) : (
                  <button
                    type="button"
                    className="community-btn"
                    onClick={() => void handleLoadOlder(true)}
                  >
                    Retry
                  </button>
                )}
              </div>
            )}

            {nextCursor !== null && !isInitialLoading && (
              <>
                <div
                  ref={sentinelRef}
                  className="community-feed__sentinel"
                  aria-hidden="true"
                />
                <div className="community-feed__pagination">
                  <button
                    type="button"
                    className="community-btn"
                    disabled={loadingMore}
                    onClick={() => void handleLoadOlder(true)}
                  >
                    {loadingMore ? "Loading more posts…" : "Load more"}
                  </button>
                </div>
              </>
            )}

            <div className="visually-hidden" aria-live="polite" aria-atomic="true">
              {liveAnnouncement}
            </div>
          </div>

          {showRightRail && (
            <div className="community-feed__rail">
              <JoinedGroupsRail groups={joinedGroups} />
            </div>
          )}
        </div>
      </main>

      {!mine && (
        <PostComposerModal
          open={composerOpen}
          session={session}
          loginFrom={loginFrom}
          onClose={() => setComposerOpen(false)}
          onPostCreated={handlePostCreated}
          onPostImageUploaded={appendImageToPostInFeed}
          onStatusNotice={setStatusNotice}
        />
      )}

      {deletingPost && (
        <CommunityConfirmDialog
          title="Delete post?"
          description="This permanently removes the post and all of its comments."
          confirmLabel="Delete post"
          confirmingLabel="Deleting…"
          destructive
          onConfirm={confirmDeletePost}
          onClose={() => setDeletingPost(null)}
        />
      )}
    </div>
  );
}
