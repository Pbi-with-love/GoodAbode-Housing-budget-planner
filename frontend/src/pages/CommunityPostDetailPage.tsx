import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import CommunityConfirmDialog from "../components/CommunityConfirmDialog";
import { CommunitySignedOutView, CommunitySubNav } from "../components/CommunityNav";
import Navigation from "../components/Navigation";
import OverflowMenu, { type OverflowMenuItem } from "../components/OverflowMenu";
import PostImageGallery from "../components/PostImageGallery";
import PostImagesEditor from "../components/PostImagesEditor";
import ReactionBar, { type ReactionUpdate } from "../components/ReactionBar";
import UserAvatar from "../components/UserAvatar";
import {
  canCommentOnPost,
  canDeleteComment,
  canDeletePost,
  canEditComment,
  canEditPost,
  formatSocialDate,
  roleLabel,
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
  createComment,
  deleteComment,
  deletePost,
  getGroup,
  getPost,
  joinGroup,
  listPostComments,
  updateComment,
  updatePost,
} from "../services/socialService";
import "./CommunityPostDetailPage.css";

const COMMENTS_PAGE_SIZE = 20;

type ErrorBannerState = {
  message: string;
  status: number | null;
};

type DeletedBackLink = {
  to: string;
  label: string;
};

type DetailState = {
  loadedPostId: string | null;
  post: SocialPost | null;
  group: SocialGroup | null;
  groupLoadError: string;
  comments: SocialComment[];
  commentsNextCursor: string | null;
  loadError: string;
  loadErrorStatus: number | null;
  commentsError: ErrorBannerState | null;
  notFound: boolean;
  deletedNotice: string | null;
  deletedBackLink: DeletedBackLink | null;
};

function mergeHeadComments(
  previous: SocialComment[],
  headItems: SocialComment[],
  headNextCursor: string | null,
  hasLoadedMore: boolean,
): { comments: SocialComment[]; keptTail: boolean } {
  if (!hasLoadedMore || headNextCursor === null || headItems.length === 0) {
    return { comments: headItems, keptTail: false };
  }
  const headIds = new Set(headItems.map((item) => item.id));
  const newestHead = headItems[headItems.length - 1]!;
  const newestTime = Date.parse(newestHead.created_at);
  const preservedTail = previous.filter((item) => {
    if (headIds.has(item.id)) return false;
    const itemTime = Date.parse(item.created_at);
    if (Number.isFinite(itemTime) && Number.isFinite(newestTime)) {
      if (itemTime > newestTime) return true;
      if (itemTime === newestTime && item.id > newestHead.id) return true;
      return false;
    }
    return item.created_at > newestHead.created_at;
  });
  if (preservedTail.length === 0) {
    return { comments: headItems, keptTail: false };
  }
  return { comments: [...headItems, ...preservedTail], keptTail: true };
}

function mergeUniqueComments(
  existing: SocialComment[],
  incoming: SocialComment[],
): SocialComment[] {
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

export default function CommunityPostDetailPage() {
  const { postId = "" } = useParams<{ postId: string }>();
  const { session, user } = useAuth();
  const location = useLocation();
  const loginFrom = `${location.pathname}${location.search}`;
  const navigate = useNavigate();

  const editPostTitleId = useId();
  const editPostBodyId = useId();
  const newCommentId = useId();
  const commentInputRef = useRef<HTMLTextAreaElement | null>(null);
  const editPostTitleRef = useRef<HTMLInputElement | null>(null);
  const postMenuTriggerRef = useRef<HTMLButtonElement | null>(null);
  const wasEditingPostRef = useRef(false);
  const editCommentTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const commentMenuTriggerRefs = useRef<Map<string, HTMLButtonElement | null>>(new Map());
  const prevEditingCommentIdRef = useRef<string | null>(null);
  const hasLoadedMoreCommentsRef = useRef(false);
  const loadedCommentsCountRef = useRef(0);
  const loadMoreCommentsGenRef = useRef(0);

  const [detail, setDetail] = useState<DetailState>({
    loadedPostId: null,
    post: null,
    group: null,
    groupLoadError: "",
    comments: [],
    commentsNextCursor: null,
    loadError: "",
    loadErrorStatus: null,
    commentsError: null,
    notFound: false,
    deletedNotice: null,
    deletedBackLink: null,
  });

  const [retrying, setRetrying] = useState(false);
  const [statusNotice, setStatusNotice] = useState("");

  const [editingPost, setEditingPost] = useState(false);
  const [postTitleDraft, setPostTitleDraft] = useState("");
  const [postBodyDraft, setPostBodyDraft] = useState("");
  const [savingPost, setSavingPost] = useState(false);
  const [postActionError, setPostActionError] = useState<ErrorBannerState | null>(null);
  const [confirmDeletePostOpen, setConfirmDeletePostOpen] = useState(false);

  const [loadingMoreComments, setLoadingMoreComments] = useState(false);
  const [loadMoreCommentsError, setLoadMoreCommentsError] = useState<ErrorBannerState | null>(null);

  const [newCommentBody, setNewCommentBody] = useState("");
  const [submittingComment, setSubmittingComment] = useState(false);
  const [newCommentError, setNewCommentError] = useState<ErrorBannerState | null>(null);

  const [joiningGroup, setJoiningGroup] = useState(false);
  const [joinError, setJoinError] = useState<ErrorBannerState | null>(null);

  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editCommentBody, setEditCommentBody] = useState("");
  const [savingComment, setSavingComment] = useState(false);
  const [editCommentError, setEditCommentError] = useState<ErrorBannerState | null>(null);
  const [deletingComment, setDeletingComment] = useState<SocialComment | null>(null);

  const isCurrentPost = detail.loadedPostId === postId;
  const currentPost = isCurrentPost ? detail.post : null;
  const currentGroup = isCurrentPost ? detail.group : null;
  const currentGroupLoadError = isCurrentPost ? detail.groupLoadError : "";
  const currentComments = isCurrentPost ? detail.comments : [];
  const commentsNextCursor = isCurrentPost ? detail.commentsNextCursor : null;
  const currentLoadError = isCurrentPost ? detail.loadError : "";
  const currentLoadErrorStatus = isCurrentPost ? detail.loadErrorStatus : null;
  const currentCommentsError = isCurrentPost ? detail.commentsError : null;
  const currentNotFound = isCurrentPost ? detail.notFound : false;
  const currentDeletedNotice = isCurrentPost ? detail.deletedNotice : null;
  const currentDeletedBackLink = isCurrentPost ? detail.deletedBackLink : null;

  const postGroupId = currentPost?.group_id ?? null;

  const targets = useMemo<SocialTarget[]>(() => {
    if (!postId) return [];
    if (postGroupId) {
      return [
        { kind: "post", id: postId },
        { kind: "group", id: postGroupId },
      ];
    }
    return [{ kind: "post", id: postId }];
  }, [postId, postGroupId]);

  const fetchDetail = useCallback(
    async (
      signal?: AbortSignal,
      reason: "initial" | "event" | "resync" | "reconnect" | "focus" | "poll" = "initial",
    ) => {
      if (!session || !postId) return;
      const replaceTail =
        reason === "initial" || reason === "resync" || reason === "reconnect";
      const fetchLimit =
        !replaceTail && hasLoadedMoreCommentsRef.current
          ? Math.min(100, Math.max(COMMENTS_PAGE_SIZE, loadedCommentsCountRef.current + COMMENTS_PAGE_SIZE))
          : COMMENTS_PAGE_SIZE;

      const [postResult, commentsResult] = await Promise.allSettled([
        getPost(session, postId, signal),
        listPostComments(session, postId, { limit: fetchLimit }, signal),
      ]);

      if (signal?.aborted) return;

      if (postResult.status === "rejected") {
        const status = socialErrorStatus(postResult.reason);
        if (status === 404) {
          setDetail({
            loadedPostId: postId,
            post: null,
            group: null,
            groupLoadError: "",
            comments: [],
            commentsNextCursor: null,
            loadError: "",
            loadErrorStatus: 404,
            commentsError: null,
            notFound: true,
            deletedNotice: null,
            deletedBackLink: null,
          });
          return;
        }
        setDetail((prev) => ({
          loadedPostId: postId,
          post: prev.loadedPostId === postId ? prev.post : null,
          group: prev.loadedPostId === postId ? prev.group : null,
          groupLoadError: prev.loadedPostId === postId ? prev.groupLoadError : "",
          comments: prev.loadedPostId === postId ? prev.comments : [],
          commentsNextCursor:
            prev.loadedPostId === postId ? prev.commentsNextCursor : null,
          loadError: socialErrorText(postResult.reason, "Unable to load this post."),
          loadErrorStatus: status,
          commentsError: null,
          notFound: false,
          deletedNotice: null,
          deletedBackLink: null,
        }));
        return;
      }

      const fetchedPost = postResult.value;
      let fetchedGroup: SocialGroup | null = null;
      let groupLoadError = "";
      if (fetchedPost.group_id) {
        try {
          fetchedGroup = await getGroup(session, fetchedPost.group_id, signal);
        } catch (err) {
          fetchedGroup = null;
          if (socialErrorStatus(err) !== 404) {
            groupLoadError = socialErrorText(
              err,
              "Unable to verify group membership right now.",
            );
          }
        }
        if (signal?.aborted) return;
      }

      if (commentsResult.status === "fulfilled") {
        loadMoreCommentsGenRef.current += 1;
        if (replaceTail) {
          hasLoadedMoreCommentsRef.current = false;
        }
        setDetail((prev) => {
          const samePost = prev.loadedPostId === postId;
          const merged =
            samePost && !replaceTail
              ? mergeHeadComments(
                  prev.comments,
                  commentsResult.value.items,
                  commentsResult.value.next_cursor,
                  hasLoadedMoreCommentsRef.current,
                )
              : { comments: commentsResult.value.items, keptTail: false };
          loadedCommentsCountRef.current = merged.comments.length;
          return {
            loadedPostId: postId,
            post: fetchedPost,
            group: fetchedGroup,
            groupLoadError,
            comments: merged.comments,
            commentsNextCursor: merged.keptTail
              ? prev.commentsNextCursor
              : commentsResult.value.next_cursor,
            loadError: "",
            loadErrorStatus: null,
            commentsError: null,
            notFound: false,
            deletedNotice: null,
            deletedBackLink: null,
          };
        });
        setLoadMoreCommentsError(null);
      } else {
        setDetail((prev) => ({
          loadedPostId: postId,
          post: fetchedPost,
          group: fetchedGroup,
          groupLoadError,
          comments: prev.loadedPostId === postId ? prev.comments : [],
          commentsNextCursor:
            prev.loadedPostId === postId ? prev.commentsNextCursor : null,
          loadError: "",
          loadErrorStatus: null,
          commentsError: {
            message: socialErrorText(
              commentsResult.reason,
              "Unable to load comments.",
            ),
            status: socialErrorStatus(commentsResult.reason),
          },
          notFound: false,
          deletedNotice: null,
          deletedBackLink: null,
        }));
      }
    },
    [session, postId],
  );

  const matchesEvent = useCallback(
    (event: SocialChangedEvent): boolean => {
      if (event.resource === "post" && event.id === postId) return true;
      if (event.resource === "comment" && event.post_id === postId) return true;
      if (postGroupId && event.resource === "group" && event.id === postGroupId) {
        return true;
      }
      if (
        postGroupId &&
        event.resource === "membership" &&
        event.group_id === postGroupId
      ) {
        return true;
      }
      return false;
    },
    [postId, postGroupId],
  );

  const handleRealtimeEvent = useCallback(
    (event: SocialChangedEvent): boolean | void => {
      if (
        event.resource === "post" &&
        event.action === "deleted" &&
        event.id === postId
      ) {
        setDetail((prev) => {
          const prevPost = prev.loadedPostId === postId ? prev.post : null;
          const prevGroup = prev.loadedPostId === postId ? prev.group : null;
          const backLink: DeletedBackLink = prevPost?.group_id
            ? {
                to: `/community/groups/${prevPost.group_id}`,
                label: prevGroup
                  ? `Back to ${prevGroup.name}`
                  : "Back to group",
              }
            : { to: "/community", label: "Back to General feed" };

          return {
            loadedPostId: postId,
            post: null,
            group: null,
            groupLoadError: "",
            comments: [],
            commentsNextCursor: null,
            loadError: "",
            loadErrorStatus: null,
            commentsError: null,
            notFound: false,
            deletedNotice: "This post has been deleted.",
            deletedBackLink: backLink,
          };
        });
        setEditingPost(false);
        setConfirmDeletePostOpen(false);
        setDeletingComment(null);
        return false;
      }

      if (
        postGroupId &&
        event.resource === "group" &&
        event.action === "deleted" &&
        event.id === postGroupId
      ) {
        setDetail({
          loadedPostId: postId,
          post: null,
          group: null,
          groupLoadError: "",
          comments: [],
          commentsNextCursor: null,
          loadError: "",
          loadErrorStatus: null,
          commentsError: null,
          notFound: false,
          deletedNotice: "The group containing this post has been deleted.",
          deletedBackLink: { to: "/community", label: "Back to General feed" },
        });
        setEditingPost(false);
        setConfirmDeletePostOpen(false);
        setDeletingComment(null);
        return false;
      }

      return true;
    },
    [postId, postGroupId],
  );

  const handleLiveRefresh = useCallback(
    async (
      reason: "initial" | "event" | "resync" | "reconnect" | "focus" | "poll",
      signal: AbortSignal,
    ) => {
      await fetchDetail(signal, reason);
    },
    [fetchDetail],
  );

  useSocialLiveSync({
    enabled: Boolean(session) && Boolean(postId) && !currentDeletedNotice,
    targets,
    refreshKey: postId,
    matchesEvent,
    onEvent: handleRealtimeEvent,
    onRefresh: handleLiveRefresh,
  });

  useEffect(() => {
    if (editingPost) {
      wasEditingPostRef.current = true;
      editPostTitleRef.current?.focus();
    } else if (wasEditingPostRef.current) {
      wasEditingPostRef.current = false;
      postMenuTriggerRef.current?.focus();
    }
  }, [editingPost]);

  useEffect(() => {
    if (editingCommentId) {
      prevEditingCommentIdRef.current = editingCommentId;
      editCommentTextareaRef.current?.focus();
    } else if (prevEditingCommentIdRef.current) {
      const targetId = prevEditingCommentIdRef.current;
      prevEditingCommentIdRef.current = null;
      commentMenuTriggerRefs.current.get(targetId)?.focus();
    }
  }, [editingCommentId]);

  if (!session) {
    return <CommunitySignedOutView heading="Community post" />;
  }

  const isInitialLoading = !isCurrentPost || retrying;
  const groupRole = currentPost?.group_id ? currentGroup?.my_role : undefined;
  const canEditCurrentPost = currentPost
    ? canEditPost(user, currentPost, groupRole)
    : false;
  const canDeleteCurrentPost = currentPost
    ? canDeletePost(user, currentPost, groupRole)
    : false;
  const canAddComment = currentPost
    ? canCommentOnPost(currentPost.group_id, currentGroup?.my_role)
    : false;

  async function handleRetry() {
    setRetrying(true);
    setDetail((prev) => ({
      ...prev,
      loadError: "",
      loadErrorStatus: null,
      commentsError: null,
    }));
    try {
      await fetchDetail();
    } finally {
      setRetrying(false);
    }
  }

  function startPostEdit() {
    if (!currentPost) return;
    setEditingPost(true);
    setPostTitleDraft(currentPost.title ?? "");
    setPostBodyDraft(currentPost.body);
    setPostActionError(null);
    setStatusNotice("");
  }

  function cancelPostEdit() {
    setEditingPost(false);
    setPostTitleDraft("");
    setPostBodyDraft("");
    setPostActionError(null);
  }

  async function handleSavePostEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session || !currentPost || savingPost) return;
    const trimmedBody = postBodyDraft.trim();
    const trimmedTitle = postTitleDraft.trim();
    if (!trimmedBody) {
      setPostActionError({ message: "Post body cannot be empty.", status: null });
      return;
    }

    setSavingPost(true);
    setPostActionError(null);
    try {
      const updated = await updatePost(session, currentPost.id, {
        title: trimmedTitle || null,
        body: trimmedBody,
      });
      setDetail((prev) =>
        prev.loadedPostId === postId ? { ...prev, post: updated } : prev,
      );
      setEditingPost(false);
      setStatusNotice("Post updated.");
    } catch (err) {
      setPostActionError({
        message: socialErrorText(err, "Could not update post."),
        status: socialErrorStatus(err),
      });
    } finally {
      setSavingPost(false);
    }
  }

  function handlePostReactionsUpdated(next: ReactionUpdate) {
    setDetail((prev) =>
      prev.loadedPostId === postId && prev.post
        ? {
            ...prev,
            post: {
              ...prev.post,
              reactions: next.reactions,
              my_reaction: next.my_reaction,
            },
          }
        : prev,
    );
  }

  function handlePostImagesUpdated(nextImages: PostImage[]) {
    setDetail((prev) =>
      prev.loadedPostId === postId && prev.post
        ? { ...prev, post: { ...prev.post, images: nextImages } }
        : prev,
    );
  }

  function handleCommentReactionsUpdated(commentId: string, next: ReactionUpdate) {
    setDetail((prev) =>
      prev.loadedPostId === postId
        ? {
            ...prev,
            comments: prev.comments.map((item) =>
              item.id === commentId
                ? {
                    ...item,
                    reactions: next.reactions,
                    my_reaction: next.my_reaction,
                  }
                : item,
            ),
          }
        : prev,
    );
  }

  async function confirmDeleteCurrentPost() {
    if (!session || !currentPost) return;
    const targetBack = currentPost.group_id
      ? `/community/groups/${currentPost.group_id}`
      : "/community";
    await deletePost(session, currentPost.id);
    navigate(targetBack, { replace: true });
  }

  async function handleLoadMoreComments() {
    if (!session || !postId || !commentsNextCursor || loadingMoreComments) return;
    setLoadingMoreComments(true);
    const gen = loadMoreCommentsGenRef.current;
    setLoadMoreCommentsError(null);
    try {
      const page = await listPostComments(session, postId, {
        after: commentsNextCursor,
        limit: COMMENTS_PAGE_SIZE,
      });
      if (gen !== loadMoreCommentsGenRef.current) return;
      hasLoadedMoreCommentsRef.current = true;
      setDetail((prev) => {
        if (prev.loadedPostId !== postId) return prev;
        const nextComments = mergeUniqueComments(prev.comments, page.items);
        loadedCommentsCountRef.current = nextComments.length;
        return {
          ...prev,
          comments: nextComments,
          commentsNextCursor: page.next_cursor,
        };
      });
    } catch (err) {
      if (gen !== loadMoreCommentsGenRef.current) return;
      setLoadMoreCommentsError({
        message: socialErrorText(err, "Could not load more comments."),
        status: socialErrorStatus(err),
      });
    } finally {
      setLoadingMoreComments(false);
    }
  }

  async function handleCreateComment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session || !currentPost || submittingComment) return;
    const trimmedBody = newCommentBody.trim();
    if (!trimmedBody) {
      setNewCommentError({
        message: "Please enter a comment before posting.",
        status: null,
      });
      return;
    }

    setSubmittingComment(true);
    setNewCommentError(null);
    setStatusNotice("");
    try {
      const created = await createComment(session, currentPost.id, trimmedBody);
      setNewCommentBody("");
      setDetail((prev) => {
        if (prev.loadedPostId !== postId || !prev.post) return prev;
        const alreadyPresent = prev.comments.some((item) => item.id === created.id);
        const nextComments =
          prev.commentsNextCursor === null
            ? mergeUniqueComments(prev.comments, [created])
            : prev.comments;
        const nextCount = alreadyPresent
          ? prev.post.comment_count
          : prev.post.comment_count + 1;
        return {
          ...prev,
          post: { ...prev.post, comment_count: nextCount },
          comments: nextComments,
        };
      });
      setStatusNotice(
        commentsNextCursor === null
          ? "Comment posted."
          : "Comment posted. Load more comments to view it at the end of the thread.",
      );
    } catch (err) {
      setNewCommentError({
        message: socialErrorText(err, "Could not post comment."),
        status: socialErrorStatus(err),
      });
    } finally {
      setSubmittingComment(false);
    }
  }

  async function handleJoinGroup() {
    if (!session || !currentGroup || joiningGroup) return;
    setJoiningGroup(true);
    setJoinError(null);
    setStatusNotice("");
    try {
      const membership = await joinGroup(session, currentGroup.id);
      setDetail((prev) => {
        if (prev.loadedPostId !== postId || !prev.group) return prev;
        return {
          ...prev,
          group: {
            ...prev.group,
            my_role: membership.role,
            member_count:
              prev.group.my_role === null
                ? prev.group.member_count + 1
                : prev.group.member_count,
          },
        };
      });
      setStatusNotice(`Joined ${currentGroup.name}. You can now comment on this post.`);
    } catch (err) {
      setJoinError({
        message: socialErrorText(err, "Could not join group."),
        status: socialErrorStatus(err),
      });
    } finally {
      setJoiningGroup(false);
    }
  }

  function startCommentEdit(comment: SocialComment) {
    setEditingCommentId(comment.id);
    setEditCommentBody(comment.body);
    setEditCommentError(null);
    setStatusNotice("");
  }

  function cancelCommentEdit() {
    setEditingCommentId(null);
    setEditCommentBody("");
    setEditCommentError(null);
  }

  async function handleSaveCommentEdit(
    event: FormEvent<HTMLFormElement>,
    commentId: string,
  ) {
    event.preventDefault();
    if (!session || savingComment) return;
    const trimmedBody = editCommentBody.trim();
    if (!trimmedBody) {
      setEditCommentError({
        message: "Comment cannot be empty.",
        status: null,
      });
      return;
    }

    setSavingComment(true);
    setEditCommentError(null);
    try {
      const updated = await updateComment(session, commentId, trimmedBody);
      setDetail((prev) => {
        if (prev.loadedPostId !== postId) return prev;
        return {
          ...prev,
          comments: prev.comments.map((item) =>
            item.id === commentId ? updated : item,
          ),
        };
      });
      setEditingCommentId(null);
      setEditCommentBody("");
      setStatusNotice("Comment updated.");
    } catch (err) {
      setEditCommentError({
        message: socialErrorText(err, "Could not update comment."),
        status: socialErrorStatus(err),
      });
    } finally {
      setSavingComment(false);
    }
  }

  async function confirmDeleteComment() {
    if (!session || !deletingComment) return;
    const targetId = deletingComment.id;
    try {
      await deleteComment(session, targetId);
    } catch (err) {
      if (socialErrorStatus(err) !== 404) throw err;
    }
    setDetail((prev) => {
      if (prev.loadedPostId !== postId) return prev;
      const hadComment = prev.comments.some((item) => item.id === targetId);
      return {
        ...prev,
        comments: prev.comments.filter((item) => item.id !== targetId),
        post: prev.post
          ? {
              ...prev.post,
              comment_count: hadComment
                ? Math.max(0, prev.post.comment_count - 1)
                : prev.post.comment_count,
            }
          : null,
      };
    });
    if (editingCommentId === targetId) {
      cancelCommentEdit();
    }
    setStatusNotice("Comment deleted.");
  }

  return (
    <div className="community-page">
      <Navigation />
      <main className="community-main community-post-detail">
        <CommunitySubNav />

        {currentDeletedNotice ? (
          <section className="community-empty" role="status">
            <h1>Post unavailable</h1>
            <p>{currentDeletedNotice}</p>
            <Link
              className="community-btn community-btn--primary"
              to={currentDeletedBackLink?.to ?? "/community"}
            >
              {currentDeletedBackLink?.label ?? "Back to General feed"}
            </Link>
          </section>
        ) : currentNotFound ? (
          <section className="community-empty">
            <h1>Post not found</h1>
            <p>This post may have been removed or the link may be invalid.</p>
            <Link className="community-btn community-btn--primary" to="/community">
              ← Back to General feed
            </Link>
          </section>
        ) : (
          <>
            {currentPost && (
              <div className="community-post-detail__back">
                {currentPost.group_id ? (
                  <Link to={`/community/groups/${currentPost.group_id}`}>
                    ← Back to {currentGroup?.name ?? "group"}
                  </Link>
                ) : (
                  <Link to="/community">← Back to General feed</Link>
                )}
              </div>
            )}

            {statusNotice && (
              <p className="community-notice" role="status">
                {statusNotice}
              </p>
            )}

            {currentLoadError && (
              <div className="community-alert" role="alert">
                <span>
                  {currentLoadErrorStatus === 401
                    ? "Your session has expired. Please sign in again."
                    : currentLoadError}
                </span>
                {currentLoadErrorStatus === 401 ? (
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
              <p className="community-post-detail__status" role="status">
                Loading post…
              </p>
            )}

            {currentPost && (
              <>
                <article className="community-post-detail__card">
                  <header className="community-post-detail__header">
                    <div className="community-post-detail__author-row">
                      <UserAvatar name={currentPost.author.name} size="md" />
                      <div className="community-post-detail__author-info">
                        <span className="community-post-detail__author">
                          {currentPost.author.name}
                        </span>
                        <div className="community-post-detail__meta">
                          <time
                            className="community-post-detail__date"
                            dateTime={currentPost.created_at}
                          >
                            {formatSocialDate(currentPost.created_at)}
                          </time>
                          {currentPost.updated_at !== currentPost.created_at && (
                            <span className="community-post-detail__edited">(edited)</span>
                          )}
                          {currentPost.group_id && currentGroup && (
                            <Link
                              className="community-post-detail__group-link"
                              to={`/community/groups/${currentGroup.id}`}
                            >
                              {currentGroup.name}
                            </Link>
                          )}
                          {currentGroup?.my_role && (
                            <span className="community-role-badge">
                              {roleLabel(currentGroup.my_role)}
                            </span>
                          )}
                        </div>
                      </div>

                      {!editingPost && (canEditCurrentPost || canDeleteCurrentPost) && (
                        <OverflowMenu
                          label="Post actions"
                          triggerRef={postMenuTriggerRef}
                          items={[
                            ...(canEditCurrentPost
                              ? [
                                  {
                                    id: "edit-post",
                                    label: "Edit post",
                                    onSelect: startPostEdit,
                                  } satisfies OverflowMenuItem,
                                ]
                              : []),
                            ...(canDeleteCurrentPost
                              ? [
                                  {
                                    id: "delete-post",
                                    label: "Delete post",
                                    destructive: true,
                                    onSelect: () => setConfirmDeletePostOpen(true),
                                  } satisfies OverflowMenuItem,
                                ]
                              : []),
                          ]}
                        />
                      )}
                    </div>

                    <h1>{currentPost.title ?? `Post by ${currentPost.author.name}`}</h1>
                  </header>

                  {editingPost ? (
                    <div className="community-post-detail__edit-section">
                      <form
                        className="community-post-detail__form"
                        onSubmit={(event) => void handleSavePostEdit(event)}
                      >
                        <div className="community-post-detail__field">
                          <label htmlFor={editPostTitleId}>Title (optional)</label>
                          <input
                            ref={editPostTitleRef}
                            id={editPostTitleId}
                            type="text"
                            value={postTitleDraft}
                            onChange={(event) => setPostTitleDraft(event.target.value)}
                            disabled={savingPost}
                          />
                        </div>

                        <div className="community-post-detail__field">
                          <label htmlFor={editPostBodyId}>Post body</label>
                          <textarea
                            id={editPostBodyId}
                            rows={5}
                            required
                            value={postBodyDraft}
                            onChange={(event) => setPostBodyDraft(event.target.value)}
                            disabled={savingPost}
                          />
                        </div>

                        {postActionError && (
                          <div className="community-alert" role="alert">
                            <span>
                              {postActionError.status === 401
                                ? "Your session has expired. Please sign in again."
                                : postActionError.message}
                            </span>
                            {postActionError.status === 401 && (
                              <Link className="community-btn" to="/login" state={{ from: loginFrom }}>
                                Sign in
                              </Link>
                            )}
                          </div>
                        )}

                        <div className="community-post-detail__actions">
                          <button
                            type="submit"
                            className="community-btn community-btn--primary"
                            disabled={savingPost}
                          >
                            {savingPost ? "Saving…" : "Save changes"}
                          </button>
                          <button
                            type="button"
                            className="community-btn"
                            onClick={cancelPostEdit}
                            disabled={savingPost}
                          >
                            Cancel
                          </button>
                        </div>
                      </form>

                      <PostImagesEditor
                        session={session}
                        postId={currentPost.id}
                        images={currentPost.images}
                        onImagesChange={handlePostImagesUpdated}
                        disabled={savingPost}
                      />
                    </div>
                  ) : (
                    <>
                      <p className="community-post-detail__body">{currentPost.body}</p>
                      <PostImageGallery images={currentPost.images} variant="detail" />
                      <div className="community-post-detail__footer">
                        <ReactionBar
                          layout="split"
                          session={session}
                          targetKind="post"
                          targetId={currentPost.id}
                          reactions={currentPost.reactions}
                          myReaction={currentPost.my_reaction}
                          onReactionsChange={handlePostReactionsUpdated}
                          summaryEnd={
                            <span className="community-post-detail__comment-meta">
                              {currentPost.comment_count === 1
                                ? "1 comment"
                                : `${currentPost.comment_count} comments`}
                            </span>
                          }
                          actionSlot={
                            canAddComment ? (
                              <button
                                type="button"
                                className="community-post-detail__action-btn"
                                onClick={() => commentInputRef.current?.focus()}
                              >
                                <svg
                                  width="16"
                                  height="16"
                                  viewBox="0 0 24 24"
                                  fill="none"
                                  stroke="currentColor"
                                  strokeWidth="2"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  aria-hidden="true"
                                  focusable="false"
                                >
                                  <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                                </svg>
                                <span>Comment</span>
                              </button>
                            ) : undefined
                          }
                        />
                      </div>
                    </>
                  )}
                </article>

                <section
                  className="community-comments"
                  aria-labelledby="comments-heading"
                >
                  <div className="community-comments__header">
                    <h2 id="comments-heading">
                      Comments ({currentPost.comment_count})
                    </h2>
                  </div>

                  {currentCommentsError && (
                    <div className="community-alert" role="alert">
                      <span>
                        {currentCommentsError.status === 401
                          ? "Your session has expired. Please sign in again."
                          : currentCommentsError.message}
                      </span>
                      {currentCommentsError.status === 401 ? (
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

                  {!currentCommentsError && currentComments.length === 0 && (
                    <div className="community-empty">
                      <p>No comments yet.</p>
                    </div>
                  )}

                  {currentComments.length > 0 && (
                    <ol className="community-comments__list">
                      {currentComments.map((comment) => {
                        const isEditing = editingCommentId === comment.id;
                        const isEdited = comment.updated_at !== comment.created_at;
                        const editable = canEditComment(
                          user,
                          comment,
                          currentPost.group_id,
                          groupRole,
                        );
                        const deletable = canDeleteComment(
                          user,
                          comment,
                          currentPost.group_id,
                          groupRole,
                        );
                        const editCommentInputId = `edit-comment-${comment.id}`;

                        return (
                          <li key={comment.id} className="community-comments__item">
                            <article className="community-comment-card">
                              <header className="community-comment-card__header">
                                <UserAvatar name={comment.author.name} size="sm" />
                                <div className="community-comment-card__meta">
                                  <span className="community-comment-card__author">
                                    {comment.author.name}
                                  </span>
                                  <time
                                    className="community-comment-card__date"
                                    dateTime={comment.created_at}
                                  >
                                    {formatSocialDate(comment.created_at)}
                                  </time>
                                  {isEdited && (
                                    <span className="community-comment-card__edited">
                                      (edited)
                                    </span>
                                  )}
                                </div>
                                {!isEditing && (editable || deletable) && (
                                  <OverflowMenu
                                    label="Comment actions"
                                    size="sm"
                                    triggerRef={{
                                      get current() {
                                        return (
                                          commentMenuTriggerRefs.current.get(comment.id) ?? null
                                        );
                                      },
                                      set current(el: HTMLButtonElement | null) {
                                        if (el) {
                                          commentMenuTriggerRefs.current.set(comment.id, el);
                                        } else {
                                          commentMenuTriggerRefs.current.delete(comment.id);
                                        }
                                      },
                                    }}
                                    items={[
                                      ...(editable
                                        ? [
                                            {
                                              id: "edit-comment",
                                              label: "Edit",
                                              onSelect: () => startCommentEdit(comment),
                                            } satisfies OverflowMenuItem,
                                          ]
                                        : []),
                                      ...(deletable
                                        ? [
                                            {
                                              id: "delete-comment",
                                              label: "Delete",
                                              destructive: true,
                                              onSelect: () => setDeletingComment(comment),
                                            } satisfies OverflowMenuItem,
                                          ]
                                        : []),
                                    ]}
                                  />
                                )}
                              </header>

                              {isEditing ? (
                                <form
                                  className="community-post-detail__form"
                                  onSubmit={(event) =>
                                    void handleSaveCommentEdit(event, comment.id)
                                  }
                                >
                                  <div className="community-post-detail__field">
                                    <label htmlFor={editCommentInputId}>
                                      Edit comment
                                    </label>
                                    <textarea
                                      ref={editCommentTextareaRef}
                                      id={editCommentInputId}
                                      rows={3}
                                      required
                                      value={editCommentBody}
                                      onChange={(event) =>
                                        setEditCommentBody(event.target.value)
                                      }
                                      disabled={savingComment}
                                    />
                                  </div>

                                  {editCommentError && (
                                    <div className="community-alert" role="alert">
                                      <span>
                                        {editCommentError.status === 401
                                          ? "Your session has expired. Please sign in again."
                                          : editCommentError.message}
                                      </span>
                                      {editCommentError.status === 401 && (
                                        <Link className="community-btn" to="/login" state={{ from: loginFrom }}>
                                          Sign in
                                        </Link>
                                      )}
                                    </div>
                                  )}

                                  <div className="community-post-detail__actions">
                                    <button
                                      type="submit"
                                      className="community-btn community-btn--primary"
                                      disabled={savingComment}
                                    >
                                      {savingComment ? "Saving…" : "Save"}
                                    </button>
                                    <button
                                      type="button"
                                      className="community-btn"
                                      onClick={cancelCommentEdit}
                                      disabled={savingComment}
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                </form>
                              ) : (
                                <>
                                  <p className="community-comment-card__body">
                                    {comment.body}
                                  </p>
                                  <div className="community-comment-card__footer">
                                    <ReactionBar
                                      session={session}
                                      targetKind="comment"
                                      targetId={comment.id}
                                      reactions={comment.reactions}
                                      myReaction={comment.my_reaction}
                                      onReactionsChange={(next) =>
                                        handleCommentReactionsUpdated(comment.id, next)
                                      }
                                    />
                                  </div>
                                </>
                              )}
                            </article>
                          </li>
                        );
                      })}
                    </ol>
                  )}

                  {loadMoreCommentsError && (
                    <div className="community-alert" role="alert">
                      <span>
                        {loadMoreCommentsError.status === 401
                          ? "Your session has expired. Please sign in again."
                          : loadMoreCommentsError.message}
                      </span>
                      {loadMoreCommentsError.status === 401 ? (
                        <Link className="community-btn" to="/login" state={{ from: loginFrom }}>
                          Sign in
                        </Link>
                      ) : (
                        <button
                          type="button"
                          className="community-btn"
                          onClick={() => void handleLoadMoreComments()}
                        >
                          Retry
                        </button>
                      )}
                    </div>
                  )}

                  {commentsNextCursor !== null && (
                    <div className="community-comments__pagination">
                      <button
                        type="button"
                        className="community-btn"
                        disabled={loadingMoreComments}
                        onClick={() => void handleLoadMoreComments()}
                      >
                        {loadingMoreComments
                          ? "Loading more comments…"
                          : "Load more comments"}
                      </button>
                    </div>
                  )}

                  {canAddComment ? (
                    <form
                      className="community-comments__composer"
                      onSubmit={(event) => void handleCreateComment(event)}
                    >
                      <div className="community-post-detail__field">
                        <label htmlFor={newCommentId}>Add a comment</label>
                        <textarea
                          ref={commentInputRef}
                          id={newCommentId}
                          rows={3}
                          required
                          value={newCommentBody}
                          onChange={(event) => setNewCommentBody(event.target.value)}
                          placeholder="Write a helpful reply…"
                          disabled={submittingComment}
                        />
                      </div>

                      {newCommentError && (
                        <div className="community-alert" role="alert">
                          <span>
                            {newCommentError.status === 401
                              ? "Your session has expired. Please sign in again."
                              : newCommentError.message}
                          </span>
                          {newCommentError.status === 401 && (
                            <Link className="community-btn" to="/login" state={{ from: loginFrom }}>
                              Sign in
                            </Link>
                          )}
                        </div>
                      )}

                      <div className="community-comments__composer-actions">
                        <button
                          type="submit"
                          className="community-btn community-btn--primary"
                          disabled={submittingComment}
                        >
                          {submittingComment ? "Posting…" : "Post comment"}
                        </button>
                      </div>
                    </form>
                  ) : (
                    currentPost.group_id !== null &&
                    (currentGroup && currentGroup.my_role === null ? (
                      <div className="community-comments__join-gate">
                        <p>
                          Join {currentGroup.name} to comment on this post.
                        </p>
                        {joinError && (
                          <div className="community-alert" role="alert">
                            <span>
                              {joinError.status === 401
                                ? "Your session has expired. Please sign in again."
                                : joinError.message}
                            </span>
                            {joinError.status === 401 && (
                              <Link className="community-btn" to="/login" state={{ from: loginFrom }}>
                                Sign in
                              </Link>
                            )}
                          </div>
                        )}
                        <button
                          type="button"
                          className="community-btn community-btn--primary"
                          disabled={joiningGroup}
                          onClick={() => void handleJoinGroup()}
                        >
                          {joiningGroup ? "Joining…" : "Join group"}
                        </button>
                      </div>
                    ) : (
                      currentGroupLoadError && (
                        <div className="community-alert" role="alert">
                          <span>{currentGroupLoadError}</span>
                          <button
                            type="button"
                            className="community-btn"
                            onClick={() => void handleRetry()}
                          >
                            Retry
                          </button>
                        </div>
                      )
                    ))
                  )}
                </section>
              </>
            )}
          </>
        )}
      </main>

      {!currentDeletedNotice && confirmDeletePostOpen && currentPost && (
        <CommunityConfirmDialog
          title="Delete post?"
          description="This permanently removes the post and all of its comments."
          confirmLabel="Delete post"
          confirmingLabel="Deleting…"
          destructive
          onConfirm={confirmDeleteCurrentPost}
          onClose={() => setConfirmDeletePostOpen(false)}
        />
      )}

      {!currentDeletedNotice && deletingComment && (
        <CommunityConfirmDialog
          title="Delete comment?"
          description="This permanently removes this comment."
          confirmLabel="Delete comment"
          confirmingLabel="Deleting…"
          destructive
          onConfirm={confirmDeleteComment}
          onClose={() => setDeletingComment(null)}
        />
      )}
    </div>
  );
}
