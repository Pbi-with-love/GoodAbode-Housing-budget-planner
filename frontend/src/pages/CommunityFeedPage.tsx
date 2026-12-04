import { useCallback, useId, useRef, useState, type FormEvent } from "react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import CommunityConfirmDialog from "../components/CommunityConfirmDialog";
import { CommunitySignedOutView, CommunitySubNav } from "../components/CommunityNav";
import Navigation from "../components/Navigation";
import PostImageGallery from "../components/PostImageGallery";
import PostImagePicker, { usePostImageComposer } from "../components/PostImagePicker";
import PostImagesEditor from "../components/PostImagesEditor";
import ReactionBar, { type ReactionUpdate } from "../components/ReactionBar";
import {
  canDeletePost,
  canEditPost,
  formatSocialDate,
  socialErrorStatus,
  socialErrorText,
  type PostImage,
  type SocialPost,
} from "../lib/social";
import {
  useSocialLiveSync,
  type SocialChangedEvent,
  type SocialTarget,
} from "../realtime/SocialRealtimeContext";
import {
  createPost,
  deletePost,
  listGeneralPosts,
  listMyPosts,
  updatePost,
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

function commentCountLabel(count: number): string {
  return count === 1 ? "1 comment" : `${count} comments`;
}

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

export default function CommunityFeedPage({ mine = false }: { mine?: boolean }) {
  const { session, user } = useAuth();
  const location = useLocation();
  const loginFrom = `${location.pathname}${location.search}`;
  const titleInputId = useId();
  const bodyInputId = useId();
  const hasLoadedOlderRef = useRef(false);
  const loadOlderGenRef = useRef(0);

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

  const [composerTitle, setComposerTitle] = useState("");
  const [composerBody, setComposerBody] = useState("");
  const [publishing, setPublishing] = useState(false);
  const [composerError, setComposerError] = useState<ErrorBannerState | null>(null);
  const [statusNotice, setStatusNotice] = useState("");
  const imageComposer = usePostImageComposer();
  const composerPhotosId = useId();

  const [editingPostId, setEditingPostId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editBody, setEditBody] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<ErrorBannerState | null>(null);

  const [deletingPost, setDeletingPost] = useState<SocialPost | null>(null);

  const fetchHead = useCallback(
    async (
      signal?: AbortSignal,
      reason: "initial" | "event" | "resync" | "reconnect" | "focus" | "poll" = "initial",
    ) => {
      if (!session) return;
      const replaceTail =
        reason === "initial" || reason === "resync" || reason === "reconnect";
      try {
        const page = mine
          ? await listMyPosts(session, { limit: PAGE_SIZE }, signal)
          : await listGeneralPosts(session, { limit: PAGE_SIZE }, signal);
        if (signal?.aborted) return;
        loadOlderGenRef.current += 1;
        if (replaceTail) {
          hasLoadedOlderRef.current = false;
        }
        setFeed((prev) => {
          const sameMode = prev.mode === mine;
          const merged =
            sameMode && !replaceTail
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
    (event: SocialChangedEvent) => {
      if (event.resource === "post" && event.action === "deleted") {
        setFeed((prev) =>
          prev.mode === mine
            ? { ...prev, posts: prev.posts.filter((item) => item.id !== event.id) }
            : prev,
        );
      }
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

  if (!session) {
    return (
      <CommunitySignedOutView
        heading={mine ? "My posts" : "Community feed"}
      />
    );
  }

  const isModeMismatch = feed.mode !== mine;
  const isInitialLoading = !feed.loaded || isModeMismatch || retrying;
  const posts = isModeMismatch ? [] : feed.posts;
  const nextCursor = isModeMismatch ? null : feed.nextCursor;
  const loadError = isModeMismatch ? "" : feed.error;
  const loadErrorStatus = isModeMismatch ? null : feed.errorStatus;

  async function handleRetry() {
    setRetrying(true);
    setFeed((prev) => ({ ...prev, error: "", errorStatus: null }));
    try {
      await fetchHead();
    } finally {
      setRetrying(false);
    }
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

  async function handleRetryComposerImages(itemId?: string) {
    if (!session || !imageComposer.failedPostId) return;
    const targetPostId = imageComposer.failedPostId;
    const { remainingFailedCount } = await imageComposer.retryFailed(
      session,
      itemId,
      (uploaded) => appendImageToPostInFeed(targetPostId, uploaded),
    );
    if (remainingFailedCount === 0) {
      setStatusNotice("All photos uploaded.");
    }
  }

  async function handlePublish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session || publishing || imageComposer.uploading) return;
    const trimmedBody = composerBody.trim();
    const trimmedTitle = composerTitle.trim();
    if (!trimmedBody) {
      setComposerError({ message: "Please write something before publishing.", status: null });
      return;
    }

    if (imageComposer.failedPostId !== null) {
      imageComposer.discardFailed();
    }
    const shouldUploadQueued = imageComposer.items.some(
      (item) => item.status === "pending",
    );

    setPublishing(true);
    setComposerError(null);
    setStatusNotice("");
    try {
      const created = await createPost(session, {
        title: trimmedTitle || null,
        body: trimmedBody,
      });
      setComposerTitle("");
      setComposerBody("");
      setFeed((prev) => ({
        mode: mine,
        loaded: true,
        posts: prependUniquePost(prev.mode === mine ? prev.posts : [], created),
        nextCursor: prev.mode === mine ? prev.nextCursor : null,
        error: "",
        errorStatus: null,
      }));
      if (shouldUploadQueued) {
        const { failedCount } = await imageComposer.uploadForPost(
          session,
          created.id,
          (uploaded) => appendImageToPostInFeed(created.id, uploaded),
        );
        if (failedCount === 0) {
          setStatusNotice("Post published.");
        }
      } else {
        setStatusNotice("Post published.");
      }
    } catch (err) {
      setComposerError({
        message: socialErrorText(err, "Could not publish post."),
        status: socialErrorStatus(err),
      });
    } finally {
      setPublishing(false);
    }
  }

  async function handleLoadOlder() {
    if (!session || !nextCursor || loadingMore) return;
    const gen = loadOlderGenRef.current;
    setLoadingMore(true);
    setLoadMoreError(null);
    try {
      const page = mine
        ? await listMyPosts(session, { before: nextCursor, limit: PAGE_SIZE })
        : await listGeneralPosts(session, { before: nextCursor, limit: PAGE_SIZE });
      if (gen !== loadOlderGenRef.current) return;
      hasLoadedOlderRef.current = true;
      setFeed((prev) => {
        if (prev.mode !== mine) return prev;
        return {
          ...prev,
          posts: mergeUniquePosts(prev.posts, page.items),
          nextCursor: page.next_cursor,
        };
      });
    } catch (err) {
      if (gen !== loadOlderGenRef.current) return;
      setLoadMoreError({
        message: socialErrorText(err, "Could not load older posts."),
        status: socialErrorStatus(err),
      });
    } finally {
      setLoadingMore(false);
    }
  }

  function startEdit(post: SocialPost) {
    setEditingPostId(post.id);
    setEditTitle(post.title ?? "");
    setEditBody(post.body);
    setEditError(null);
    setStatusNotice("");
  }

  function cancelEdit() {
    setEditingPostId(null);
    setEditTitle("");
    setEditBody("");
    setEditError(null);
  }

  async function handleSaveEdit(event: FormEvent<HTMLFormElement>, postId: string) {
    event.preventDefault();
    if (!session || savingEdit) return;
    const trimmedBody = editBody.trim();
    const trimmedTitle = editTitle.trim();
    if (!trimmedBody) {
      setEditError({ message: "Post body cannot be empty.", status: null });
      return;
    }

    setSavingEdit(true);
    setEditError(null);
    try {
      const updated = await updatePost(session, postId, {
        title: trimmedTitle || null,
        body: trimmedBody,
      });
      setFeed((prev) => {
        if (prev.mode !== mine) return prev;
        return {
          ...prev,
          posts: prev.posts.map((item) => (item.id === postId ? updated : item)),
        };
      });
      setEditingPostId(null);
      setEditTitle("");
      setEditBody("");
      setStatusNotice("Post updated.");
    } catch (err) {
      setEditError({
        message: socialErrorText(err, "Could not update post."),
        status: socialErrorStatus(err),
      });
    } finally {
      setSavingEdit(false);
    }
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
    if (editingPostId === targetId) {
      cancelEdit();
    }
    setStatusNotice("Post deleted.");
  }

  return (
    <div className="community-page">
      <Navigation />
      <main className="community-main community-feed">
        <CommunitySubNav />

        <header className="community-feed__header">
          <h1>{mine ? "My posts" : "Community feed"}</h1>
          <p className="community-feed__subtitle">
            {mine
              ? "Posts you have shared in the general feed and across your groups."
              : "Share updates, tips, and neighborhood discussions with everyone."}
          </p>
        </header>

        {!mine && (
          <section
            className="community-feed__composer"
            aria-labelledby="compose-post-heading"
          >
            <h2 id="compose-post-heading">Create a post</h2>
            <form className="community-feed__form" onSubmit={(event) => void handlePublish(event)}>
              <div className="community-feed__field">
                <label htmlFor={titleInputId}>Title (optional)</label>
                <input
                  id={titleInputId}
                  type="text"
                  value={composerTitle}
                  onChange={(event) => setComposerTitle(event.target.value)}
                  placeholder="Give your post a short headline"
                  disabled={publishing}
                />
              </div>

              <div className="community-feed__field">
                <label htmlFor={bodyInputId}>Post body</label>
                <textarea
                  id={bodyInputId}
                  rows={4}
                  required
                  value={composerBody}
                  onChange={(event) => setComposerBody(event.target.value)}
                  placeholder="What would you like to share with the community?"
                  disabled={publishing || imageComposer.uploading}
                />
              </div>

              <PostImagePicker
                inputId={composerPhotosId}
                items={imageComposer.items}
                onAddFiles={imageComposer.addFiles}
                onRemoveItem={imageComposer.removeItem}
                onRetryItem={
                  imageComposer.failedPostId
                    ? (id) => void handleRetryComposerImages(id)
                    : undefined
                }
                onRetryAll={
                  imageComposer.failedPostId
                    ? () => void handleRetryComposerImages()
                    : undefined
                }
                validationErrors={imageComposer.validationErrors}
                disabled={publishing || imageComposer.uploading}
              />

              {imageComposer.failedPostId &&
                imageComposer.items.some((item) => item.status === "error") && (
                  <div className="community-alert" role="alert">
                    <span>
                      {(() => {
                        const failedCount = imageComposer.items.filter(
                          (item) => item.status === "error",
                        ).length;
                        return `Post published; ${failedCount} ${failedCount === 1 ? "photo" : "photos"} failed to upload.`;
                      })()}
                    </span>
                    <div className="community-feed__partial-actions">
                      <Link
                        className="community-btn"
                        to={`/community/posts/${imageComposer.failedPostId}`}
                      >
                        Edit post
                      </Link>
                      <button
                        type="button"
                        className="community-btn"
                        disabled={imageComposer.uploading}
                        onClick={imageComposer.clearAll}
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                )}

              {composerError && (
                <div className="community-alert" role="alert">
                  <span>
                    {composerError.status === 401
                      ? "Your session has expired. Please sign in again."
                      : composerError.message}
                  </span>
                  {composerError.status === 401 && (
                    <Link className="community-btn" to="/login" state={{ from: loginFrom }}>
                      Sign in
                    </Link>
                  )}
                </div>
              )}

              <div className="community-feed__form-actions">
                <button
                  type="submit"
                  className="community-btn community-btn--primary"
                  disabled={publishing || imageComposer.uploading}
                >
                  {publishing || imageComposer.uploading ? "Publishing…" : "Publish post"}
                </button>
              </div>
            </form>
          </section>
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
          <p className="community-feed__status" role="status">
            Loading posts…
          </p>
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
          <ol className="community-feed__list" aria-label={mine ? "Your posts" : "Community posts"}>
            {posts.map((post) => {
              const isEditing = editingPostId === post.id;
              const isEdited = post.updated_at !== post.created_at;
              const editable = canEditPost(user, post);
              const deletable = canDeletePost(user, post);
              const editTitleId = `edit-title-${post.id}`;
              const editBodyId = `edit-body-${post.id}`;

              return (
                <li key={post.id} className="community-feed__item">
                  <article className="community-post-card">
                    <header className="community-post-card__meta">
                      <span className="community-post-card__author">{post.author.name}</span>
                      <time
                        className="community-post-card__date"
                        dateTime={post.created_at}
                      >
                        {formatSocialDate(post.created_at)}
                      </time>
                      {isEdited && (
                        <span className="community-post-card__edited">(edited)</span>
                      )}
                      {mine &&
                        (post.group_id !== null ? (
                          <Link
                            className="community-post-card__group-link"
                            to={`/community/groups/${post.group_id}`}
                          >
                            View group
                          </Link>
                        ) : (
                          <span className="community-role-badge">General feed</span>
                        ))}
                    </header>

                    {isEditing ? (
                      <div className="community-post-card__edit-section">
                        <form
                          className="community-feed__form community-post-card__edit-form"
                          onSubmit={(event) => void handleSaveEdit(event, post.id)}
                        >
                          <div className="community-feed__field">
                            <label htmlFor={editTitleId}>Title (optional)</label>
                            <input
                              id={editTitleId}
                              type="text"
                              value={editTitle}
                              onChange={(event) => setEditTitle(event.target.value)}
                              disabled={savingEdit}
                            />
                          </div>

                          <div className="community-feed__field">
                            <label htmlFor={editBodyId}>Post body</label>
                            <textarea
                              id={editBodyId}
                              rows={4}
                              required
                              value={editBody}
                              onChange={(event) => setEditBody(event.target.value)}
                              disabled={savingEdit}
                            />
                          </div>

                          {editError && (
                            <div className="community-alert" role="alert">
                              <span>
                                {editError.status === 401
                                  ? "Your session has expired. Please sign in again."
                                  : editError.message}
                              </span>
                              {editError.status === 401 && (
                                <Link className="community-btn" to="/login" state={{ from: loginFrom }}>
                                  Sign in
                                </Link>
                              )}
                            </div>
                          )}

                          <div className="community-post-card__edit-actions">
                            <button
                              type="submit"
                              className="community-btn community-btn--primary"
                              disabled={savingEdit}
                            >
                              {savingEdit ? "Saving…" : "Save changes"}
                            </button>
                            <button
                              type="button"
                              className="community-btn"
                              onClick={cancelEdit}
                              disabled={savingEdit}
                            >
                              Cancel
                            </button>
                          </div>
                        </form>

                        <PostImagesEditor
                          session={session}
                          postId={post.id}
                          images={post.images}
                          onImagesChange={(nextImages) =>
                            updatePostImagesInFeed(post.id, nextImages)
                          }
                          disabled={savingEdit}
                        />
                      </div>
                    ) : (
                      <>
                        {post.title && (
                          <h2 className="community-post-card__title">
                            <Link to={`/community/posts/${post.id}`}>{post.title}</Link>
                          </h2>
                        )}
                        <p className="community-post-card__body">{post.body}</p>
                        <PostImageGallery images={post.images} variant="feed" />
                      </>
                    )}

                    <footer className="community-post-card__footer">
                      <div className="community-post-card__engagement">
                        <ReactionBar
                          session={session}
                          targetKind="post"
                          targetId={post.id}
                          reactions={post.reactions}
                          myReaction={post.my_reaction}
                          onReactionsChange={(next) =>
                            updatePostReactionsInFeed(post.id, next)
                          }
                        />
                        <Link
                          className="community-post-card__comments-link"
                          to={`/community/posts/${post.id}`}
                        >
                          {commentCountLabel(post.comment_count)}
                        </Link>
                      </div>

                      <div className="community-post-card__actions">
                        {editable && !isEditing && (
                          <button
                            type="button"
                            className="community-btn"
                            onClick={() => startEdit(post)}
                          >
                            Edit
                          </button>
                        )}
                        {deletable && (
                          <button
                            type="button"
                            className="community-btn community-btn--danger"
                            onClick={() => setDeletingPost(post)}
                          >
                            Delete
                          </button>
                        )}
                      </div>
                    </footer>
                  </article>
                </li>
              );
            })}
          </ol>
        )}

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
                onClick={() => void handleLoadOlder()}
              >
                Retry
              </button>
            )}
          </div>
        )}

        {nextCursor !== null && !isInitialLoading && (
          <div className="community-feed__pagination">
            <button
              type="button"
              className="community-btn"
              disabled={loadingMore}
              onClick={() => void handleLoadOlder()}
            >
              {loadingMore ? "Loading older posts…" : "Load older posts"}
            </button>
          </div>
        )}
      </main>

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
