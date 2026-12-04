import {
  useCallback,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import CommunityConfirmDialog from "../components/CommunityConfirmDialog";
import {
  CommunitySignedOutView,
  CommunitySubNav,
} from "../components/CommunityNav";
import Navigation from "../components/Navigation";
import PostImageGallery from "../components/PostImageGallery";
import PostImagePicker, { usePostImageComposer } from "../components/PostImagePicker";
import PostImagesEditor from "../components/PostImagesEditor";
import ReactionBar, { type ReactionUpdate } from "../components/ReactionBar";
import type { AuthSession } from "../lib/auth";
import {
  canDeleteGroup,
  canDeletePost,
  canEditGroup,
  canEditPost,
  canLeaveGroup,
  canManageMemberRoles,
  canPostInGroup,
  canRemoveGroupMember,
  canTransferOwnership,
  formatSocialDate,
  roleLabel,
  socialErrorStatus,
  socialErrorText,
  type PostImage,
  type SocialGroup,
  type SocialMember,
  type SocialPage,
  type SocialPost,
} from "../lib/social";
import {
  useSocialLiveSync,
  type SocialChangedEvent,
  type SocialTarget,
} from "../realtime/SocialRealtimeContext";
import {
  createPost,
  deleteGroup,
  deletePost,
  getGroup,
  joinGroup,
  leaveGroup,
  listGroupMembers,
  listGroupPosts,
  removeGroupMember,
  transferGroupOwnership,
  updateGroup,
  updateGroupMemberRole,
  updatePost,
  type UpdateGroupInput,
  type UpdatePostInput,
} from "../services/socialService";
import "./CommunityGroupDetailPage.css";

const POSTS_LIMIT = 20;
const MEMBERS_PAGE_SIZE = 20;

type ActiveTab = "posts" | "members";

type ConfirmState =
  | { kind: "delete-group" }
  | { kind: "delete-post"; post: SocialPost }
  | { kind: "remove-member"; member: SocialMember }
  | { kind: "transfer-ownership"; member: SocialMember };

function isAbortError(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === "AbortError") ||
    (error instanceof Error && error.name === "AbortError")
  );
}

function memberCountLabel(count: number): string {
  return count === 1 ? "1 member" : `${count} members`;
}

function commentCountLabel(count: number): string {
  return count === 1 ? "1 comment" : `${count} comments`;
}

function mergeHeadPosts(
  previous: SocialPost[],
  headItems: SocialPost[],
  headNextCursor: string | null,
  hasLoadedOlder: boolean,
): SocialPost[] {
  if (!hasLoadedOlder || headNextCursor === null || headItems.length === 0) {
    return headItems;
  }
  const headIds = new Set(headItems.map((item) => item.id));
  const oldestHead = headItems[headItems.length - 1];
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
  return [...headItems, ...preservedOlder];
}

export default function CommunityGroupDetailPage() {
  const { session } = useAuth();
  const { groupId } = useParams<{ groupId: string }>();

  if (!session) {
    return <CommunitySignedOutView heading="Community group" />;
  }

  return (
    <GroupDetailWorkspace
      key={`${groupId ?? ""}:${session.access_token}`}
      session={session}
      groupId={groupId ?? ""}
    />
  );
}

function GroupDetailWorkspace({
  session,
  groupId,
}: {
  session: AuthSession;
  groupId: string;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const from = `${location.pathname}${location.search}`;

  const [activeTab, setActiveTab] = useState<ActiveTab>("posts");
  const [membersPage, setMembersPage] = useState(1);
  const [reloadNonce, setReloadNonce] = useState(0);

  const [group, setGroup] = useState<SocialGroup | null>(null);
  const [posts, setPosts] = useState<SocialPost[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [members, setMembers] = useState<SocialPage<SocialMember> | null>(null);

  const [loading, setLoading] = useState(Boolean(groupId));
  const [loadError, setLoadError] = useState("");
  const [loadErrorStatus, setLoadErrorStatus] = useState<number | null>(null);
  const [notFound, setNotFound] = useState(!groupId);
  const [groupDeleted, setGroupDeleted] = useState(false);

  const [headerError, setHeaderError] = useState("");
  const [headerErrorStatus, setHeaderErrorStatus] = useState<number | null>(
    null,
  );
  const [membershipBusy, setMembershipBusy] = useState(false);

  const [editingGroup, setEditingGroup] = useState(false);
  const [editGroupName, setEditGroupName] = useState("");
  const [editGroupDescription, setEditGroupDescription] = useState("");
  const [savingGroup, setSavingGroup] = useState(false);
  const [editGroupError, setEditGroupError] = useState("");
  const [editGroupErrorStatus, setEditGroupErrorStatus] = useState<
    number | null
  >(null);

  const [postTitle, setPostTitle] = useState("");
  const [postBody, setPostBody] = useState("");
  const [publishingPost, setPublishingPost] = useState(false);
  const [postCreateError, setPostCreateError] = useState("");
  const [postCreateErrorStatus, setPostCreateErrorStatus] = useState<
    number | null
  >(null);
  const imageComposer = usePostImageComposer();
  const groupComposerPhotosId = useId();

  const [editingPostId, setEditingPostId] = useState<string | null>(null);
  const [editPostTitle, setEditPostTitle] = useState("");
  const [editPostBody, setEditPostBody] = useState("");
  const [savingPost, setSavingPost] = useState(false);
  const [editPostError, setEditPostError] = useState("");
  const [editPostErrorStatus, setEditPostErrorStatus] = useState<number | null>(
    null,
  );

  const [loadingOlder, setLoadingOlder] = useState(false);
  const [loadOlderError, setLoadOlderError] = useState("");
  const [loadOlderErrorStatus, setLoadOlderErrorStatus] = useState<
    number | null
  >(null);

  const [memberActionError, setMemberActionError] = useState("");
  const [memberActionErrorStatus, setMemberActionErrorStatus] = useState<
    number | null
  >(null);
  const [pendingMemberIds, setPendingMemberIds] = useState<string[]>([]);

  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);

  const hasLoadedRef = useRef(false);
  const hasLoadedOlderRef = useRef(false);
  const postsTabRef = useRef<HTMLButtonElement>(null);
  const membersTabRef = useRef<HTMLButtonElement>(null);

  const targets = useMemo<SocialTarget[]>(
    () => (groupId ? [{ kind: "group", id: groupId }] : []),
    [groupId],
  );

  const matchesEvent = useCallback(
    (event: SocialChangedEvent) =>
      (event.resource === "group" && event.id === groupId) ||
      (event.resource === "membership" && event.group_id === groupId) ||
      ((event.resource === "post" || event.resource === "comment") &&
        event.group_id === groupId),
    [groupId],
  );

  const handleRealtimeEvent = useCallback(
    (event: SocialChangedEvent) => {
      if (
        event.resource === "group" &&
        event.action === "deleted" &&
        event.id === groupId
      ) {
        setGroupDeleted(true);
        setGroup(null);
        setConfirmState(null);
        setLoading(false);
        return false;
      }
      return true;
    },
    [groupId],
  );

  const handleRefresh = useCallback(
    async (
      reason: "initial" | "event" | "resync" | "reconnect" | "focus" | "poll",
      signal: AbortSignal,
    ) => {
      if (!groupId) return;
      if (reason === "initial" && !hasLoadedRef.current) {
        setLoading(true);
        setLoadError("");
        setLoadErrorStatus(null);
      }
      try {
        const [groupResult, postsResult, membersResult] = await Promise.all([
          getGroup(session, groupId, signal),
          listGroupPosts(session, groupId, { limit: POSTS_LIMIT }, signal),
          listGroupMembers(
            session,
            groupId,
            { page: membersPage, page_size: MEMBERS_PAGE_SIZE },
            signal,
          ),
        ]);
        if (signal.aborted) return;
        hasLoadedRef.current = true;
        setGroup(groupResult);
        setPosts((prev) =>
          mergeHeadPosts(
            prev,
            postsResult.items,
            postsResult.next_cursor,
            hasLoadedOlderRef.current,
          ),
        );
        if (!hasLoadedOlderRef.current || postsResult.next_cursor === null) {
          setNextCursor(postsResult.next_cursor);
        }
        setMembers(membersResult);
        setNotFound(false);
        setLoadError("");
        setLoadErrorStatus(null);
        setLoading(false);

        if (
          membersResult.items.length === 0 &&
          membersResult.total > 0 &&
          membersPage > 1
        ) {
          const maxPage = Math.max(
            1,
            Math.ceil(membersResult.total / membersResult.page_size),
          );
          if (maxPage < membersPage) {
            setMembersPage(maxPage);
          }
        }
      } catch (err) {
        if (signal.aborted || isAbortError(err)) return;
        const status = socialErrorStatus(err);
        if (status === 404) {
          setNotFound(true);
          setGroup(null);
          setLoadError("");
          setLoadErrorStatus(null);
          setLoading(false);
          return;
        }
        setLoadError(socialErrorText(err, "Could not load this group."));
        setLoadErrorStatus(status);
        setLoading(false);
      }
    },
    [groupId, membersPage, session],
  );

  useSocialLiveSync({
    enabled: Boolean(session && groupId) && !groupDeleted && !notFound,
    targets,
    refreshKey: `${groupId}:${membersPage}:${reloadNonce}`,
    matchesEvent,
    onEvent: handleRealtimeEvent,
    onRefresh: handleRefresh,
  });

  function renderErrorAlert(
    message: string,
    status: number | null,
    onRetry?: () => void,
  ) {
    return (
      <div role="alert" className="community-alert">
        <span>
          {status === 401
            ? "Your session has expired. Please sign in again."
            : message}
        </span>
        {status === 401 ? (
          <Link className="community-btn" to="/login" state={{ from }}>
            Sign in
          </Link>
        ) : (
          onRetry && (
            <button
              type="button"
              className="community-btn"
              onClick={onRetry}
            >
              Retry
            </button>
          )
        )}
      </div>
    );
  }

  function handleTabKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (
      event.key !== "ArrowLeft" &&
      event.key !== "ArrowRight" &&
      event.key !== "Home" &&
      event.key !== "End"
    ) {
      return;
    }
    event.preventDefault();
    const nextTab: ActiveTab =
      event.key === "Home"
        ? "posts"
        : event.key === "End"
          ? "members"
          : activeTab === "posts"
            ? "members"
            : "posts";
    setActiveTab(nextTab);
    if (nextTab === "posts") {
      postsTabRef.current?.focus();
    } else {
      membersTabRef.current?.focus();
    }
  }

  async function handleJoinGroup() {
    if (!group || membershipBusy) return;
    setMembershipBusy(true);
    setHeaderError("");
    setHeaderErrorStatus(null);
    try {
      const membership = await joinGroup(session, group.id);
      setGroup((prev) =>
        prev
          ? {
              ...prev,
              my_role: membership.role,
              member_count:
                prev.my_role === null
                  ? prev.member_count + 1
                  : prev.member_count,
            }
          : prev,
      );
      setReloadNonce((value) => value + 1);
    } catch (err) {
      setHeaderError(socialErrorText(err, "Could not join group."));
      setHeaderErrorStatus(socialErrorStatus(err));
    } finally {
      setMembershipBusy(false);
    }
  }

  async function handleLeaveGroup() {
    if (!group || membershipBusy) return;
    setMembershipBusy(true);
    setHeaderError("");
    setHeaderErrorStatus(null);
    try {
      await leaveGroup(session, group.id);
      setGroup((prev) =>
        prev
          ? {
              ...prev,
              my_role: null,
              member_count: Math.max(0, prev.member_count - 1),
            }
          : prev,
      );
      setEditingGroup(false);
      setReloadNonce((value) => value + 1);
    } catch (err) {
      setHeaderError(socialErrorText(err, "Could not leave group."));
      setHeaderErrorStatus(socialErrorStatus(err));
    } finally {
      setMembershipBusy(false);
    }
  }

  function openEditGroupForm() {
    if (!group) return;
    setEditGroupName(group.name);
    setEditGroupDescription(group.description ?? "");
    setEditGroupError("");
    setEditGroupErrorStatus(null);
    setEditingGroup(true);
  }

  async function handleSaveGroup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!group || savingGroup) return;
    const trimmedName = editGroupName.trim();
    if (!trimmedName) {
      setEditGroupError("Group name is required.");
      setEditGroupErrorStatus(null);
      return;
    }
    const nextDescription = editGroupDescription.trim() || null;
    const patch: UpdateGroupInput = {};
    if (trimmedName !== group.name) {
      patch.name = trimmedName;
    }
    if (nextDescription !== (group.description ?? null)) {
      patch.description = nextDescription;
    }
    if (Object.keys(patch).length === 0) {
      setEditGroupError("Make a change before saving.");
      setEditGroupErrorStatus(null);
      return;
    }

    setSavingGroup(true);
    setEditGroupError("");
    setEditGroupErrorStatus(null);
    try {
      const updated = await updateGroup(session, group.id, patch);
      setGroup(updated);
      setEditingGroup(false);
    } catch (err) {
      setEditGroupError(socialErrorText(err, "Could not update group."));
      setEditGroupErrorStatus(socialErrorStatus(err));
    } finally {
      setSavingGroup(false);
    }
  }

  function handlePostReactionsUpdated(postId: string, next: ReactionUpdate) {
    setPosts((prev) =>
      prev.map((item) =>
        item.id === postId
          ? {
              ...item,
              reactions: next.reactions,
              my_reaction: next.my_reaction,
            }
          : item,
      ),
    );
  }

  function appendImageToGroupPost(postId: string, uploaded: PostImage) {
    setPosts((prev) =>
      prev.map((item) => {
        if (item.id !== postId) return item;
        const nextImages = [
          ...item.images.filter((img) => img.id !== uploaded.id),
          uploaded,
        ].sort((a, b) => a.display_order - b.display_order);
        return { ...item, images: nextImages };
      }),
    );
  }

  function updateGroupPostImages(postId: string, nextImages: PostImage[]) {
    setPosts((prev) =>
      prev.map((item) =>
        item.id === postId ? { ...item, images: nextImages } : item,
      ),
    );
  }

  async function handleRetryGroupComposerImages(itemId?: string) {
    if (!imageComposer.failedPostId) return;
    const targetPostId = imageComposer.failedPostId;
    await imageComposer.retryFailed(session, itemId, (uploaded) =>
      appendImageToGroupPost(targetPostId, uploaded),
    );
  }

  async function handlePublishPost(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!group || publishingPost || imageComposer.uploading) return;
    const trimmedBody = postBody.trim();
    if (!trimmedBody) {
      setPostCreateError("Post body is required.");
      setPostCreateErrorStatus(null);
      return;
    }
    if (imageComposer.failedPostId !== null) {
      imageComposer.discardFailed();
    }
    const shouldUploadQueued = imageComposer.items.some(
      (item) => item.status === "pending",
    );

    setPublishingPost(true);
    setPostCreateError("");
    setPostCreateErrorStatus(null);
    try {
      const created = await createPost(session, {
        title: postTitle.trim() || null,
        body: trimmedBody,
        group_id: group.id,
      });
      setPostTitle("");
      setPostBody("");
      setPosts((prev) => [
        created,
        ...prev.filter((item) => item.id !== created.id),
      ]);
      if (shouldUploadQueued) {
        await imageComposer.uploadForPost(session, created.id, (uploaded) =>
          appendImageToGroupPost(created.id, uploaded),
        );
      }
    } catch (err) {
      setPostCreateError(socialErrorText(err, "Could not publish post."));
      setPostCreateErrorStatus(socialErrorStatus(err));
    } finally {
      setPublishingPost(false);
    }
  }

  function startEditPost(post: SocialPost) {
    setEditingPostId(post.id);
    setEditPostTitle(post.title ?? "");
    setEditPostBody(post.body);
    setEditPostError("");
    setEditPostErrorStatus(null);
  }

  async function handleSavePostEdit(
    event: FormEvent<HTMLFormElement>,
    post: SocialPost,
  ) {
    event.preventDefault();
    if (savingPost) return;
    const trimmedBody = editPostBody.trim();
    if (!trimmedBody) {
      setEditPostError("Post body is required.");
      setEditPostErrorStatus(null);
      return;
    }
    const nextTitle = editPostTitle.trim() || null;
    const patch: UpdatePostInput = {};
    if (trimmedBody !== post.body) {
      patch.body = trimmedBody;
    }
    if (nextTitle !== (post.title ?? null)) {
      patch.title = nextTitle;
    }
    if (Object.keys(patch).length === 0) {
      setEditPostError("Make a change before saving.");
      setEditPostErrorStatus(null);
      return;
    }

    setSavingPost(true);
    setEditPostError("");
    setEditPostErrorStatus(null);
    try {
      const updated = await updatePost(session, post.id, patch);
      setPosts((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      );
      setEditingPostId(null);
    } catch (err) {
      setEditPostError(socialErrorText(err, "Could not update post."));
      setEditPostErrorStatus(socialErrorStatus(err));
    } finally {
      setSavingPost(false);
    }
  }

  async function handleLoadOlderPosts() {
    if (!group || !nextCursor || loadingOlder) return;
    setLoadingOlder(true);
    setLoadOlderError("");
    setLoadOlderErrorStatus(null);
    try {
      const older = await listGroupPosts(session, group.id, {
        before: nextCursor,
        limit: POSTS_LIMIT,
      });
      hasLoadedOlderRef.current = true;
      setPosts((prev) => {
        const seen = new Set(prev.map((item) => item.id));
        const unique = older.items.filter((item) => !seen.has(item.id));
        return [...prev, ...unique];
      });
      setNextCursor(older.next_cursor);
    } catch (err) {
      setLoadOlderError(socialErrorText(err, "Could not load older posts."));
      setLoadOlderErrorStatus(socialErrorStatus(err));
    } finally {
      setLoadingOlder(false);
    }
  }

  async function handleToggleMemberRole(
    member: SocialMember,
    nextRole: "admin" | "member",
  ) {
    if (!group || pendingMemberIds.includes(member.user_id)) return;
    setPendingMemberIds((prev) => [...prev, member.user_id]);
    setMemberActionError("");
    setMemberActionErrorStatus(null);
    try {
      const updated = await updateGroupMemberRole(
        session,
        group.id,
        member.user_id,
        nextRole,
      );
      setMembers((prev) =>
        prev
          ? {
              ...prev,
              items: prev.items.map((item) =>
                item.user_id === member.user_id
                  ? { ...item, role: updated.role }
                  : item,
              ),
            }
          : prev,
      );
    } catch (err) {
      setMemberActionError(
        socialErrorText(err, "Could not update member role."),
      );
      setMemberActionErrorStatus(socialErrorStatus(err));
    } finally {
      setPendingMemberIds((prev) => prev.filter((id) => id !== member.user_id));
    }
  }

  async function handleConfirmDialogAction() {
    if (!confirmState || !group) return;
    if (confirmState.kind === "delete-group") {
      await deleteGroup(session, group.id);
      navigate("/community/groups");
      return;
    }
    if (confirmState.kind === "delete-post") {
      const targetId = confirmState.post.id;
      await deletePost(session, targetId);
      setPosts((prev) => prev.filter((item) => item.id !== targetId));
      if (editingPostId === targetId) {
        setEditingPostId(null);
      }
      return;
    }
    if (confirmState.kind === "remove-member") {
      const targetId = confirmState.member.user_id;
      await removeGroupMember(session, group.id, targetId);
      setGroup((prev) =>
        prev
          ? { ...prev, member_count: Math.max(0, prev.member_count - 1) }
          : prev,
      );
      setMembers((prev) =>
        prev
          ? {
              ...prev,
              total: Math.max(0, prev.total - 1),
              items: prev.items.filter((item) => item.user_id !== targetId),
            }
          : prev,
      );
      if (members && members.items.length === 1 && membersPage > 1) {
        setMembersPage((value) => Math.max(1, value - 1));
      } else {
        setReloadNonce((value) => value + 1);
      }
      return;
    }
    if (confirmState.kind === "transfer-ownership") {
      const targetId = confirmState.member.user_id;
      const updatedGroup = await transferGroupOwnership(
        session,
        group.id,
        targetId,
      );
      setGroup(updatedGroup);
      setMembers((prev) =>
        prev
          ? {
              ...prev,
              items: prev.items.map((item) => {
                if (item.user_id === targetId) {
                  return { ...item, role: "owner" };
                }
                if (item.user_id === session.user.id) {
                  return { ...item, role: "admin" };
                }
                return item;
              }),
            }
          : prev,
      );
      setReloadNonce((value) => value + 1);
    }
  }

  const memberTotalPages = members
    ? Math.max(1, Math.ceil(members.total / members.page_size))
    : 1;

  return (
    <div className="community-page">
      <Navigation />
      <main className="community-main">
        <CommunitySubNav />

        <Link className="group-detail__back" to="/community/groups">
          ← Back to groups
        </Link>

        {groupDeleted || notFound ? (
          <section className="group-detail__deleted" role="status">
            <h1>{groupDeleted ? "Group deleted" : "Group not found"}</h1>
            <p>
              {groupDeleted
                ? "This group has been deleted and is no longer available."
                : "This group was not found or may have been deleted."}
            </p>
            <Link
              className="community-btn community-btn--primary"
              to="/community/groups"
            >
              Browse community groups
            </Link>
          </section>
        ) : (
          <>
            {loadError &&
              renderErrorAlert(loadError, loadErrorStatus, () =>
                setReloadNonce((value) => value + 1),
              )}

            {loading && !group && !loadError && (
              <p role="status">Loading group…</p>
            )}

            {group && (
              <>
                <header className="group-detail__header">
                  <div className="group-detail__title-row">
                    <h1>{group.name}</h1>
                    {group.my_role !== null && (
                      <span className="community-role-badge">
                        {roleLabel(group.my_role)}
                      </span>
                    )}
                  </div>

                  {group.description && (
                    <p className="group-detail__description">
                      {group.description}
                    </p>
                  )}

                  <div className="group-detail__meta">
                    <span>{memberCountLabel(group.member_count)}</span>
                    <span>Created {formatSocialDate(group.created_at)}</span>
                  </div>

                  <div className="group-detail__actions">
                    {group.my_role === null && (
                      <button
                        type="button"
                        className="community-btn community-btn--primary"
                        disabled={membershipBusy}
                        onClick={() => void handleJoinGroup()}
                      >
                        {membershipBusy ? "Joining…" : "Join group"}
                      </button>
                    )}

                    {canLeaveGroup(group.my_role) && (
                      <button
                        type="button"
                        className="community-btn"
                        disabled={membershipBusy}
                        onClick={() => void handleLeaveGroup()}
                      >
                        {membershipBusy ? "Leaving…" : "Leave group"}
                      </button>
                    )}

                    {canEditGroup(group.my_role) && !editingGroup && (
                      <button
                        type="button"
                        className="community-btn"
                        onClick={openEditGroupForm}
                      >
                        Edit group
                      </button>
                    )}

                    {canDeleteGroup(group.my_role) && (
                      <button
                        type="button"
                        className="community-btn community-btn--danger"
                        onClick={() => setConfirmState({ kind: "delete-group" })}
                      >
                        Delete group
                      </button>
                    )}

                    {group.my_role === "owner" && (
                      <span className="group-detail__owner-guidance">
                        Transfer ownership to another member before leaving.
                      </span>
                    )}
                  </div>

                  {headerError &&
                    renderErrorAlert(headerError, headerErrorStatus)}

                  {editingGroup && canEditGroup(group.my_role) && (
                    <form
                      className="group-detail__edit-form"
                      onSubmit={(event) => void handleSaveGroup(event)}
                      noValidate
                    >
                      <div className="group-detail__field">
                        <label htmlFor="edit-group-name">Group name</label>
                        <input
                          id="edit-group-name"
                          type="text"
                          required
                          value={editGroupName}
                          onChange={(event) =>
                            setEditGroupName(event.target.value)
                          }
                          disabled={savingGroup}
                        />
                      </div>
                      <div className="group-detail__field">
                        <label htmlFor="edit-group-description">
                          Description
                        </label>
                        <textarea
                          id="edit-group-description"
                          value={editGroupDescription}
                          onChange={(event) =>
                            setEditGroupDescription(event.target.value)
                          }
                          disabled={savingGroup}
                        />
                      </div>
                      {editGroupError &&
                        renderErrorAlert(editGroupError, editGroupErrorStatus)}
                      <div className="group-detail__form-actions">
                        <button
                          type="submit"
                          className="community-btn community-btn--primary"
                          disabled={savingGroup}
                        >
                          {savingGroup ? "Saving…" : "Save changes"}
                        </button>
                        <button
                          type="button"
                          className="community-btn"
                          disabled={savingGroup}
                          onClick={() => {
                            setEditingGroup(false);
                            setEditGroupError("");
                            setEditGroupErrorStatus(null);
                          }}
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  )}
                </header>

                <div
                  className="group-detail__tabs"
                  role="tablist"
                  aria-label="Group sections"
                  onKeyDown={handleTabKeyDown}
                >
                  <button
                    ref={postsTabRef}
                    id="group-tab-posts"
                    type="button"
                    role="tab"
                    className="group-detail__tab"
                    aria-selected={activeTab === "posts"}
                    aria-controls="group-panel-posts"
                    tabIndex={activeTab === "posts" ? 0 : -1}
                    onClick={() => setActiveTab("posts")}
                  >
                    Posts
                  </button>
                  <button
                    ref={membersTabRef}
                    id="group-tab-members"
                    type="button"
                    role="tab"
                    className="group-detail__tab"
                    aria-selected={activeTab === "members"}
                    aria-controls="group-panel-members"
                    tabIndex={activeTab === "members" ? 0 : -1}
                    onClick={() => setActiveTab("members")}
                  >
                    Members
                  </button>
                </div>

                {activeTab === "posts" && (
                  <section
                    id="group-panel-posts"
                    role="tabpanel"
                    aria-labelledby="group-tab-posts"
                    className="group-detail__panel"
                  >
                    {canPostInGroup(group.my_role) ? (
                      <form
                        className="group-detail__composer"
                        onSubmit={(event) => void handlePublishPost(event)}
                        noValidate
                      >
                        <h2>New group post</h2>
                        <div className="group-detail__field">
                          <label htmlFor="group-post-title">
                            Title (optional)
                          </label>
                          <input
                            id="group-post-title"
                            type="text"
                            value={postTitle}
                            onChange={(event) =>
                              setPostTitle(event.target.value)
                            }
                            disabled={publishingPost}
                          />
                        </div>
                        <div className="group-detail__field">
                          <label htmlFor="group-post-body">Post body</label>
                          <textarea
                            id="group-post-body"
                            required
                            value={postBody}
                            onChange={(event) =>
                              setPostBody(event.target.value)
                            }
                            disabled={publishingPost || imageComposer.uploading}
                          />
                        </div>
                        <PostImagePicker
                          inputId={groupComposerPhotosId}
                          items={imageComposer.items}
                          onAddFiles={imageComposer.addFiles}
                          onRemoveItem={imageComposer.removeItem}
                          onRetryItem={
                            imageComposer.failedPostId
                              ? (id) => void handleRetryGroupComposerImages(id)
                              : undefined
                          }
                          onRetryAll={
                            imageComposer.failedPostId
                              ? () => void handleRetryGroupComposerImages()
                              : undefined
                          }
                          validationErrors={imageComposer.validationErrors}
                          disabled={publishingPost || imageComposer.uploading}
                        />
                        {imageComposer.failedPostId &&
                          imageComposer.items.some(
                            (item) => item.status === "error",
                          ) && (
                            <div className="community-alert" role="alert">
                              <span>
                                {(() => {
                                  const failedCount = imageComposer.items.filter(
                                    (item) => item.status === "error",
                                  ).length;
                                  return `Post published; ${failedCount} ${failedCount === 1 ? "photo" : "photos"} failed to upload.`;
                                })()}
                              </span>
                              <div className="group-detail__partial-actions">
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
                        {postCreateError &&
                          renderErrorAlert(
                            postCreateError,
                            postCreateErrorStatus,
                          )}
                        <div className="group-detail__form-actions">
                          <button
                            type="submit"
                            className="community-btn community-btn--primary"
                            disabled={publishingPost || imageComposer.uploading}
                          >
                            {publishingPost || imageComposer.uploading
                              ? "Publishing…"
                              : "Publish post"}
                          </button>
                        </div>
                      </form>
                    ) : (
                      <div className="group-detail__join-notice">
                        <p>Join this group to publish posts and comment.</p>
                        <button
                          type="button"
                          className="community-btn community-btn--primary"
                          disabled={membershipBusy}
                          onClick={() => void handleJoinGroup()}
                        >
                          {membershipBusy ? "Joining…" : "Join group"}
                        </button>
                      </div>
                    )}

                    {posts.length === 0 ? (
                      <div className="community-empty">
                        <p>No posts in this group yet.</p>
                      </div>
                    ) : (
                      <ul className="group-posts-list">
                        {posts.map((post) => {
                          const isEditing = editingPostId === post.id;
                          const editable = canEditPost(
                            session.user,
                            post,
                            group.my_role,
                          );
                          const deletable = canDeletePost(
                            session.user,
                            post,
                            group.my_role,
                          );
                          return (
                            <li key={post.id}>
                              <article className="group-post-card">
                                <div className="group-post-card__header">
                                  <span className="group-post-card__author">
                                    {post.author.name}
                                  </span>
                                  <span>
                                    <time dateTime={post.created_at}>
                                      {formatSocialDate(post.created_at)}
                                    </time>
                                    {post.updated_at !== post.created_at &&
                                      " (edited)"}
                                  </span>
                                </div>

                                {isEditing ? (
                                  <div className="group-post-card__edit-section">
                                    <form
                                      className="group-post-card__edit-form"
                                      onSubmit={(event) =>
                                        void handleSavePostEdit(event, post)
                                      }
                                      noValidate
                                    >
                                      <div className="group-detail__field">
                                        <label
                                          htmlFor={`edit-post-title-${post.id}`}
                                        >
                                          Title (optional)
                                        </label>
                                        <input
                                          id={`edit-post-title-${post.id}`}
                                          type="text"
                                          value={editPostTitle}
                                          onChange={(event) =>
                                            setEditPostTitle(event.target.value)
                                          }
                                          disabled={savingPost}
                                        />
                                      </div>
                                      <div className="group-detail__field">
                                        <label
                                          htmlFor={`edit-post-body-${post.id}`}
                                        >
                                          Post body
                                        </label>
                                        <textarea
                                          id={`edit-post-body-${post.id}`}
                                          required
                                          value={editPostBody}
                                          onChange={(event) =>
                                            setEditPostBody(event.target.value)
                                          }
                                          disabled={savingPost}
                                        />
                                      </div>
                                      {editPostError &&
                                        renderErrorAlert(
                                          editPostError,
                                          editPostErrorStatus,
                                        )}
                                      <div className="group-detail__form-actions">
                                        <button
                                          type="submit"
                                          className="community-btn community-btn--primary"
                                          disabled={savingPost}
                                        >
                                          {savingPost
                                            ? "Saving…"
                                            : "Save changes"}
                                        </button>
                                        <button
                                          type="button"
                                          className="community-btn"
                                          disabled={savingPost}
                                          onClick={() => {
                                            setEditingPostId(null);
                                            setEditPostError("");
                                            setEditPostErrorStatus(null);
                                          }}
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
                                        updateGroupPostImages(post.id, nextImages)
                                      }
                                      disabled={savingPost}
                                    />
                                  </div>
                                ) : (
                                  <>
                                    {post.title && (
                                      <h3 className="group-post-card__title">
                                        {post.title}
                                      </h3>
                                    )}
                                    <p className="group-post-card__body">
                                      {post.body}
                                    </p>
                                    <PostImageGallery
                                      images={post.images}
                                      variant="feed"
                                    />
                                  </>
                                )}

                                <div className="group-post-card__footer">
                                  <div className="group-post-card__engagement">
                                    <ReactionBar
                                      session={session}
                                      targetKind="post"
                                      targetId={post.id}
                                      reactions={post.reactions}
                                      myReaction={post.my_reaction}
                                      onReactionsChange={(next) =>
                                        handlePostReactionsUpdated(post.id, next)
                                      }
                                    />
                                    <Link to={`/community/posts/${post.id}`}>
                                      {commentCountLabel(post.comment_count)}
                                    </Link>
                                  </div>
                                  <div className="group-post-card__actions">
                                    {editable && !isEditing && (
                                      <button
                                        type="button"
                                        className="community-btn"
                                        onClick={() => startEditPost(post)}
                                      >
                                        Edit
                                      </button>
                                    )}
                                    {deletable && (
                                      <button
                                        type="button"
                                        className="community-btn community-btn--danger"
                                        onClick={() =>
                                          setConfirmState({
                                            kind: "delete-post",
                                            post,
                                          })
                                        }
                                      >
                                        Delete
                                      </button>
                                    )}
                                  </div>
                                </div>
                              </article>
                            </li>
                          );
                        })}
                      </ul>
                    )}

                    {loadOlderError &&
                      renderErrorAlert(loadOlderError, loadOlderErrorStatus)}

                    {nextCursor !== null && (
                      <div className="group-detail__load-more">
                        <button
                          type="button"
                          className="community-btn"
                          disabled={loadingOlder}
                          onClick={() => void handleLoadOlderPosts()}
                        >
                          {loadingOlder
                            ? "Loading older posts…"
                            : "Load older posts"}
                        </button>
                      </div>
                    )}
                  </section>
                )}

                {activeTab === "members" && (
                  <section
                    id="group-panel-members"
                    role="tabpanel"
                    aria-labelledby="group-tab-members"
                    className="group-detail__panel"
                  >
                    <div className="group-members-header">
                      <h2>
                        Members ({members ? members.total : group.member_count})
                      </h2>
                    </div>

                    {memberActionError &&
                      renderErrorAlert(
                        memberActionError,
                        memberActionErrorStatus,
                      )}

                    {!members || members.items.length === 0 ? (
                      <div className="community-empty">
                        <p>No members found in this group.</p>
                      </div>
                    ) : (
                      <>
                        <ul className="group-members-list">
                          {members.items.map((member) => {
                            const isSelf = member.user_id === session.user.id;
                            const isPending = pendingMemberIds.includes(
                              member.user_id,
                            );
                            const showRoleToggle =
                              canManageMemberRoles(group.my_role) &&
                              !isSelf &&
                              member.role !== "owner";
                            const showTransfer = canTransferOwnership(
                              group.my_role,
                              member.role,
                              isSelf,
                            );
                            const showRemove = canRemoveGroupMember(
                              group.my_role,
                              member.role,
                              isSelf,
                            );
                            return (
                              <li
                                key={member.user_id}
                                className="group-member-row"
                              >
                                <div className="group-member-row__info">
                                  <div className="group-member-row__name">
                                    <span>
                                      {member.name}
                                      {isSelf && (
                                        <span className="group-member-row__you">
                                          {" "}
                                          (You)
                                        </span>
                                      )}
                                    </span>
                                    <span className="community-role-badge">
                                      {roleLabel(member.role)}
                                    </span>
                                  </div>
                                  <span className="group-member-row__joined">
                                    Joined {formatSocialDate(member.joined_at)}
                                  </span>
                                </div>

                                {(showRoleToggle ||
                                  showTransfer ||
                                  showRemove) && (
                                  <div className="group-member-row__actions">
                                    {showRoleToggle && (
                                      <button
                                        type="button"
                                        className="community-btn"
                                        disabled={isPending}
                                        onClick={() =>
                                          void handleToggleMemberRole(
                                            member,
                                            member.role === "member"
                                              ? "admin"
                                              : "member",
                                          )
                                        }
                                      >
                                        {member.role === "member"
                                          ? "Make admin"
                                          : "Demote to member"}
                                      </button>
                                    )}
                                    {showTransfer && (
                                      <button
                                        type="button"
                                        className="community-btn"
                                        disabled={isPending}
                                        onClick={() =>
                                          setConfirmState({
                                            kind: "transfer-ownership",
                                            member,
                                          })
                                        }
                                      >
                                        Transfer ownership
                                      </button>
                                    )}
                                    {showRemove && (
                                      <button
                                        type="button"
                                        className="community-btn community-btn--danger"
                                        disabled={isPending}
                                        onClick={() =>
                                          setConfirmState({
                                            kind: "remove-member",
                                            member,
                                          })
                                        }
                                      >
                                        Remove
                                      </button>
                                    )}
                                  </div>
                                )}
                              </li>
                            );
                          })}
                        </ul>

                        {members.total > members.page_size && (
                          <nav
                            className="group-members-pagination"
                            aria-label="Members pagination"
                          >
                            <button
                              type="button"
                              className="community-btn"
                              disabled={membersPage <= 1}
                              onClick={() =>
                                setMembersPage((value) =>
                                  Math.max(1, value - 1),
                                )
                              }
                            >
                              Previous
                            </button>
                            <span>
                              Page {membersPage} of {memberTotalPages} (
                              {members.total} total)
                            </span>
                            <button
                              type="button"
                              className="community-btn"
                              disabled={membersPage >= memberTotalPages}
                              onClick={() =>
                                setMembersPage((value) =>
                                  Math.min(memberTotalPages, value + 1),
                                )
                              }
                            >
                              Next
                            </button>
                          </nav>
                        )}
                      </>
                    )}
                  </section>
                )}
              </>
            )}
          </>
        )}

        {confirmState && group && (
          <CommunityConfirmDialog
            title={
              confirmState.kind === "delete-group"
                ? "Delete group?"
                : confirmState.kind === "delete-post"
                  ? "Delete post?"
                  : confirmState.kind === "transfer-ownership"
                    ? "Transfer ownership?"
                    : "Remove member?"
            }
            description={
              confirmState.kind === "delete-group"
                ? "Deleting this group will permanently delete all memberships, posts, and comments in it. This action cannot be undone."
                : confirmState.kind === "delete-post"
                  ? "This post and all of its comments will be permanently deleted."
                  : confirmState.kind === "transfer-ownership"
                    ? `You will become an admin and ${confirmState.member.name} will become the group owner.`
                    : `Remove ${confirmState.member.name} from ${group.name}? They will no longer be able to post or comment unless they rejoin.`
            }
            confirmLabel={
              confirmState.kind === "delete-group"
                ? "Delete group"
                : confirmState.kind === "delete-post"
                  ? "Delete post"
                  : confirmState.kind === "transfer-ownership"
                    ? "Transfer ownership"
                    : "Remove member"
            }
            confirmingLabel={
              confirmState.kind === "delete-group"
                ? "Deleting…"
                : confirmState.kind === "delete-post"
                  ? "Deleting…"
                  : confirmState.kind === "transfer-ownership"
                    ? "Transferring…"
                    : "Removing…"
            }
            destructive={confirmState.kind !== "transfer-ownership"}
            onConfirm={handleConfirmDialogAction}
            onClose={() => setConfirmState(null)}
          />
        )}
      </main>
    </div>
  );
}
