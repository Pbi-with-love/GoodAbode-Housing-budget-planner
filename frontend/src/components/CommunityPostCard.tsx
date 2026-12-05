import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { Link } from "react-router-dom";
import type { AuthSession, AuthUser } from "../lib/auth";
import {
  canDeletePost,
  canEditPost,
  formatSocialDate,
  getPostPreviewComments,
  socialErrorStatus,
  socialErrorText,
  totalReactionCount,
  type GroupRole,
  type PostImage,
  type SocialComment,
  type SocialPost,
} from "../lib/social";
import {
  createComment,
  listPostComments,
  updatePost,
  type UpdatePostInput,
} from "../services/socialService";
import OverflowMenu, { type OverflowMenuItem } from "./OverflowMenu";
import PostImageGallery from "./PostImageGallery";
import PostImagesEditor from "./PostImagesEditor";
import ReactionBar, { type ReactionUpdate } from "./ReactionBar";
import UserAvatar from "./UserAvatar";
import "./CommunityPostCard.css";

const EXPAND_COMMENTS_LIMIT = 10;
const COMMENT_INPUT_MAX_HEIGHT = 76;

export type CommunityPostCardProps = {
  session: AuthSession;
  user: AuthUser | null | undefined;
  post: SocialPost;
  loginFrom: string;
  posInSet?: number;
  setSize?: number;
  myGroupRole?: GroupRole | null;
  showOriginBadge?: boolean;
  canComment?: boolean;
  titleHeadingLevel?: "h2" | "h3";
  onPostUpdated: (updated: SocialPost) => void;
  onPostReactionsChange: (postId: string, next: ReactionUpdate) => void;
  onPostImagesChange: (postId: string, nextImages: PostImage[]) => void;
  onRequestDeletePost: (post: SocialPost) => void;
  onCommentCreated?: (postId: string, comment: SocialComment) => void;
  onStatusNotice?: (message: string) => void;
};

type ErrorBannerState = {
  message: string;
  status: number | null;
};

function commentCountLabel(count: number): string {
  return count === 1 ? "1 comment" : `${count} comments`;
}

function expandCommentsLabel(remaining: number, visibleCount: number): string {
  if (remaining <= 0) {
    return "View more comments";
  }
  if (visibleCount === 0) {
    return remaining === 1 ? "View 1 comment" : `View ${remaining} comments`;
  }
  return remaining === 1
    ? "View 1 more comment"
    : `View ${remaining} more comments`;
}

function mergeUniqueComments(
  existing: SocialComment[],
  incoming: SocialComment[],
): SocialComment[] {
  if (incoming.length === 0) return existing;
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

function CommentBubbleIcon() {
  return (
    <svg
      className="post-card__action-icon"
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
    </svg>
  );
}

export default function CommunityPostCard({
  session,
  user,
  post,
  loginFrom,
  posInSet,
  setSize,
  myGroupRole,
  showOriginBadge = false,
  canComment = true,
  titleHeadingLevel = "h2",
  onPostUpdated,
  onPostReactionsChange,
  onPostImagesChange,
  onRequestDeletePost,
  onCommentCreated,
  onStatusNotice,
}: CommunityPostCardProps) {
  const editTitleId = useId();
  const editBodyId = useId();
  const commentInputRef = useRef<HTMLTextAreaElement | null>(null);
  const editTitleInputRef = useRef<HTMLInputElement | null>(null);
  const menuTriggerRef = useRef<HTMLButtonElement | null>(null);
  const wasEditingRef = useRef(false);
  const mountedRef = useRef(true);
  const epochRef = useRef(0);

  const [trackedPostId, setTrackedPostId] = useState(post.id);
  const [isEditing, setIsEditing] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editBody, setEditBody] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<ErrorBannerState | null>(null);

  const [hasExpanded, setHasExpanded] = useState(false);
  const [expandedComments, setExpandedComments] = useState<SocialComment[]>([]);
  const [expandedNextCursor, setExpandedNextCursor] = useState<string | null>(
    null,
  );
  const [loadingComments, setLoadingComments] = useState(false);
  const [commentsError, setCommentsError] = useState<ErrorBannerState | null>(
    null,
  );
  const [inlineComments, setInlineComments] = useState<SocialComment[]>([]);

  const [commentDraft, setCommentDraft] = useState("");
  const [submittingComment, setSubmittingComment] = useState(false);
  const [commentSubmitError, setCommentSubmitError] =
    useState<ErrorBannerState | null>(null);

  if (post.id !== trackedPostId) {
    setTrackedPostId(post.id);
    setIsEditing(false);
    setEditTitle("");
    setEditBody("");
    setSavingEdit(false);
    setEditError(null);
    setHasExpanded(false);
    setExpandedComments([]);
    setExpandedNextCursor(null);
    setLoadingComments(false);
    setCommentsError(null);
    setInlineComments([]);
    setCommentDraft("");
    setSubmittingComment(false);
    setCommentSubmitError(null);
  }

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      epochRef.current += 1;
    };
  }, []);

  useEffect(() => {
    epochRef.current += 1;
  }, [post.id]);

  // Move focus into the edit form on enter, and back to the Post actions menu trigger on exit.
  useEffect(() => {
    if (isEditing) {
      wasEditingRef.current = true;
      editTitleInputRef.current?.focus();
    } else if (wasEditingRef.current) {
      wasEditingRef.current = false;
      menuTriggerRef.current?.focus();
    }
  }, [isEditing]);

  // If the post's comment count drops to 0 (e.g. deletions synced via realtime), clear cached local comments.
  const [trackedCommentCount, setTrackedCommentCount] = useState(post.comment_count);
  if (post.comment_count !== trackedCommentCount) {
    setTrackedCommentCount(post.comment_count);
    if (post.comment_count === 0) {
      setHasExpanded(false);
      setExpandedComments([]);
      setExpandedNextCursor(null);
      setInlineComments([]);
    } else if (hasExpanded && post.comment_count < expandedComments.length) {
      setHasExpanded(false);
      setExpandedComments([]);
      setExpandedNextCursor(null);
    }
  }

  const editable = canEditPost(user, post, myGroupRole);
  const deletable = canDeletePost(user, post, myGroupRole);
  const isEdited = post.updated_at !== post.created_at;

  const previewComments = getPostPreviewComments(post);
  const previewById = new Map(previewComments.map((c) => [c.id, c]));
  const reconciledExpanded = expandedComments.map((c) => previewById.get(c.id) ?? c);
  const reconciledInline = inlineComments.map((c) => previewById.get(c.id) ?? c);
  const baseComments = hasExpanded
    ? mergeUniqueComments(
        reconciledExpanded,
        expandedNextCursor === null ? previewComments : [],
      )
    : previewComments;
  const visibleComments = mergeUniqueComments(baseComments, reconciledInline);
  const remaining = Math.max(0, post.comment_count - visibleComments.length);
  const showExpandControl = remaining > 0 || expandedNextCursor !== null;
  const displayCommentCount = Math.max(
    post.comment_count,
    visibleComments.length,
  );
  const showCommentsSection =
    visibleComments.length > 0 ||
    showExpandControl ||
    commentsError !== null ||
    canComment;

  function startEdit() {
    setIsEditing(true);
    setEditTitle(post.title ?? "");
    setEditBody(post.body);
    setEditError(null);
  }

  function cancelEdit() {
    setIsEditing(false);
    setEditTitle("");
    setEditBody("");
    setEditError(null);
  }

  async function handleSaveEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingEdit) return;
    const trimmedBody = editBody.trim();
    const trimmedTitle = editTitle.trim();
    if (!trimmedBody) {
      setEditError({ message: "Post body cannot be empty.", status: null });
      return;
    }

    const nextTitle: string | null = trimmedTitle || null;
    const prevTitle: string | null = post.title ?? null;
    const bodyChanged = trimmedBody !== post.body;
    const titleChanged = nextTitle !== prevTitle;

    let patch: UpdatePostInput;
    if (bodyChanged && !titleChanged) {
      patch = { body: trimmedBody };
    } else if (!bodyChanged && titleChanged) {
      patch = { title: nextTitle };
    } else {
      patch = { title: nextTitle, body: trimmedBody };
    }

    const requestEpoch = epochRef.current;
    setSavingEdit(true);
    setEditError(null);
    try {
      const updated = await updatePost(session, post.id, patch);
      if (!mountedRef.current || epochRef.current !== requestEpoch) return;
      onPostUpdated(updated);
      setIsEditing(false);
      setEditTitle("");
      setEditBody("");
      onStatusNotice?.("Post updated.");
    } catch (err) {
      if (!mountedRef.current || epochRef.current !== requestEpoch) return;
      setEditError({
        message: socialErrorText(err, "Could not update post."),
        status: socialErrorStatus(err),
      });
    } finally {
      if (mountedRef.current && epochRef.current === requestEpoch) {
        setSavingEdit(false);
      }
    }
  }

  async function handleExpandComments() {
    if (loadingComments) return;
    const requestEpoch = epochRef.current;
    setLoadingComments(true);
    setCommentsError(null);
    try {
      const page = await listPostComments(session, post.id, {
        after: expandedNextCursor ?? undefined,
        limit: EXPAND_COMMENTS_LIMIT,
      });
      if (!mountedRef.current || epochRef.current !== requestEpoch) return;
      setExpandedComments((prev) =>
        hasExpanded ? mergeUniqueComments(prev, page.items) : page.items,
      );
      setHasExpanded(true);
      setExpandedNextCursor(page.next_cursor);
    } catch (err) {
      if (!mountedRef.current || epochRef.current !== requestEpoch) return;
      setCommentsError({
        message: socialErrorText(err, "Could not load comments."),
        status: socialErrorStatus(err),
      });
    } finally {
      if (mountedRef.current && epochRef.current === requestEpoch) {
        setLoadingComments(false);
      }
    }
  }

  function syncCommentInputHeight(el: HTMLTextAreaElement | null) {
    if (!el) return;
    el.style.height = "auto";
    const nextHeight = Math.min(el.scrollHeight, COMMENT_INPUT_MAX_HEIGHT);
    if (nextHeight > 0) {
      el.style.height = `${nextHeight}px`;
    }
  }

  async function submitInlineComment() {
    const trimmed = commentDraft.trim();
    if (!trimmed || submittingComment) return;

    const requestEpoch = epochRef.current;
    setSubmittingComment(true);
    setCommentSubmitError(null);
    try {
      const created = await createComment(session, post.id, trimmed);
      if (!mountedRef.current || epochRef.current !== requestEpoch) return;
      setCommentDraft("");
      if (commentInputRef.current) {
        commentInputRef.current.style.height = "";
      }
      setInlineComments((prev) => mergeUniqueComments(prev, [created]));
      onCommentCreated?.(post.id, created);
    } catch (err) {
      if (!mountedRef.current || epochRef.current !== requestEpoch) return;
      setCommentSubmitError({
        message: socialErrorText(err, "Could not post comment."),
        status: socialErrorStatus(err),
      });
    } finally {
      if (mountedRef.current && epochRef.current === requestEpoch) {
        setSubmittingComment(false);
      }
    }
  }

  function handleCommentSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submitInlineComment();
  }

  function handleCommentKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (
      event.key === "Enter" &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      void submitInlineComment();
    }
  }

  function handleFocusCommentInput() {
    commentInputRef.current?.focus();
  }

  const menuItems: OverflowMenuItem[] = [];
  if (editable) {
    menuItems.push({
      id: "edit",
      label: "Edit",
      onSelect: startEdit,
    });
  }
  if (deletable) {
    menuItems.push({
      id: "delete",
      label: "Delete",
      onSelect: () => onRequestDeletePost(post),
      destructive: true,
    });
  }

  const TitleTag = titleHeadingLevel;
  const currentAuthorName = user?.name ?? session.user.name;

  return (
    <article
      className="post-card"
      role="article"
      aria-posinset={posInSet}
      aria-setsize={setSize}
      tabIndex={-1}
    >
      <header className="post-card__header">
        <div className="post-card__author-row">
          <UserAvatar name={post.author.name} size="md" />
          <div className="post-card__author-meta">
            <span className="post-card__author">{post.author.name}</span>
            <div className="post-card__meta">
              <time className="post-card__date" dateTime={post.created_at}>
                {formatSocialDate(post.created_at)}
              </time>
              {isEdited && (
                <span className="post-card__edited">(edited)</span>
              )}
              {showOriginBadge &&
                (post.group_id !== null ? (
                  <Link
                    className="post-card__origin-link"
                    to={`/community/groups/${post.group_id}`}
                  >
                    View group
                  </Link>
                ) : (
                  <span className="community-role-badge">General feed</span>
                ))}
            </div>
          </div>
        </div>

        {(editable || deletable) && !isEditing && (
          <OverflowMenu
            label="Post actions"
            items={menuItems}
            triggerRef={menuTriggerRef}
          />
        )}
      </header>

      {isEditing ? (
        <div className="post-card__edit-section">
          <form
            className="post-card__edit-form"
            onSubmit={(event) => void handleSaveEdit(event)}
          >
            <div className="post-card__field">
              <label htmlFor={editTitleId}>Title (optional)</label>
              <input
                ref={editTitleInputRef}
                id={editTitleId}
                type="text"
                value={editTitle}
                onChange={(event) => setEditTitle(event.target.value)}
                disabled={savingEdit}
              />
            </div>

            <div className="post-card__field">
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
                  <Link
                    className="community-btn"
                    to="/login"
                    state={{ from: loginFrom }}
                  >
                    Sign in
                  </Link>
                )}
              </div>
            )}

            <div className="post-card__edit-actions">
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
              onPostImagesChange(post.id, nextImages)
            }
            disabled={savingEdit}
          />
        </div>
      ) : (
        <>
          {post.title && (
            <TitleTag className="post-card__title">
              <Link to={`/community/posts/${post.id}`}>{post.title}</Link>
            </TitleTag>
          )}
          <p className="post-card__body">{post.body}</p>
          <PostImageGallery images={post.images} variant="feed" />
        </>
      )}

      <ReactionBar
        layout="split"
        session={session}
        targetKind="post"
        targetId={post.id}
        reactions={post.reactions}
        myReaction={post.my_reaction}
        onReactionsChange={(next) => onPostReactionsChange(post.id, next)}
        summaryEnd={
          <Link
            className="post-card__comment-count"
            to={`/community/posts/${post.id}`}
          >
            {commentCountLabel(displayCommentCount)}
          </Link>
        }
        actionSlot={
          canComment ? (
            <button
              type="button"
              className="post-card__action-btn"
              onClick={handleFocusCommentInput}
            >
              <CommentBubbleIcon />
              <span>Comment</span>
            </button>
          ) : (
            <Link
              className="post-card__action-btn"
              to={`/community/posts/${post.id}`}
            >
              <CommentBubbleIcon />
              <span>Comment</span>
            </Link>
          )
        }
      />

      {showCommentsSection && (
        <section className="post-card__comments" aria-label="Comments">
          {visibleComments.length > 0 && (
            <ul className="post-card__comment-list">
              {visibleComments.map((comment) => {
                const reactionTotal = totalReactionCount(comment.reactions);
                return (
                  <li key={comment.id} className="post-card__comment-item">
                    <UserAvatar name={comment.author.name} size="sm" />
                    <div className="post-card__comment-bubble">
                      <div className="post-card__comment-header">
                        <span className="post-card__comment-author">
                          {comment.author.name}
                        </span>
                        <time
                          className="post-card__comment-time"
                          dateTime={comment.created_at}
                        >
                          {formatSocialDate(comment.created_at)}
                        </time>
                      </div>
                      <p className="post-card__comment-body">{comment.body}</p>
                      {reactionTotal > 0 && (
                        <span className="post-card__comment-reactions">
                          {reactionTotal === 1
                            ? "1 reaction"
                            : `${reactionTotal} reactions`}
                        </span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {showExpandControl && (
            <div className="post-card__comments-more-row">
              <button
                type="button"
                className="post-card__comments-more"
                disabled={loadingComments}
                onClick={() => void handleExpandComments()}
              >
                {loadingComments
                  ? "Loading comments…"
                  : expandCommentsLabel(remaining, visibleComments.length)}
              </button>
              {hasExpanded && (
                <Link
                  className="post-card__view-all"
                  to={`/community/posts/${post.id}`}
                >
                  View all
                </Link>
              )}
            </div>
          )}

          {commentsError && (
            <div
              className="community-alert post-card__comment-alert"
              role="alert"
            >
              <span>
                {commentsError.status === 401
                  ? "Your session has expired. Please sign in again."
                  : commentsError.message}
              </span>
              {commentsError.status === 401 ? (
                <Link
                  className="community-btn"
                  to="/login"
                  state={{ from: loginFrom }}
                >
                  Sign in
                </Link>
              ) : (
                <button
                  type="button"
                  className="community-btn"
                  disabled={loadingComments}
                  onClick={() => void handleExpandComments()}
                >
                  Retry
                </button>
              )}
            </div>
          )}

          {canComment && (
            <div className="post-card__comment-composer">
              <form
                className="post-card__comment-form"
                onSubmit={handleCommentSubmit}
              >
                <span className="post-card__comment-avatar">
                  <UserAvatar name={currentAuthorName} size="sm" />
                </span>
                <textarea
                  ref={commentInputRef}
                  rows={1}
                  className="post-card__comment-input"
                  aria-label="Write a comment"
                  placeholder="Write a comment…"
                  value={commentDraft}
                  disabled={submittingComment}
                  onChange={(event) => {
                    setCommentDraft(event.target.value);
                    syncCommentInputHeight(event.currentTarget);
                  }}
                  onKeyDown={handleCommentKeyDown}
                />
                <button
                  type="submit"
                  className="community-btn community-btn--primary post-card__comment-submit"
                  disabled={
                    submittingComment || commentDraft.trim().length === 0
                  }
                >
                  Post
                </button>
              </form>

              {commentSubmitError && (
                <div
                  className="community-alert post-card__comment-alert"
                  role="alert"
                >
                  <span>
                    {commentSubmitError.status === 401
                      ? "Your session has expired. Please sign in again."
                      : commentSubmitError.message}
                  </span>
                  {commentSubmitError.status === 401 && (
                    <Link
                      className="community-btn"
                      to="/login"
                      state={{ from: loginFrom }}
                    >
                      Sign in
                    </Link>
                  )}
                </div>
              )}
            </div>
          )}
        </section>
      )}
    </article>
  );
}
