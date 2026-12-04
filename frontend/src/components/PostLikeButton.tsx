import { useEffect, useRef, useState } from "react";
import type { AuthSession } from "../lib/auth";
import { socialInteractionErrorText, type SocialPost } from "../lib/social";
import { likePost, unlikePost } from "../services/socialService";
import "./PostLikeButton.css";

export type PostLikeButtonProps = {
  session: AuthSession;
  post: SocialPost;
  onPostChange?: (updated: SocialPost) => void;
};

function computeOptimisticCount(
  serverLiked: boolean,
  serverCount: number,
  desiredLiked: boolean,
): number {
  if (desiredLiked === serverLiked) return serverCount;
  return desiredLiked ? serverCount + 1 : Math.max(0, serverCount - 1);
}

function formatLikeCountLabel(count: number): string {
  return count === 1 ? "1 like" : `${count} likes`;
}

function HeartIcon() {
  return (
    <svg
      className="post-like-btn__icon"
      viewBox="0 0 24 24"
      width="16"
      height="16"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M12 21s-7.5-4.9-9.8-9.2C.6 8.6 2.3 5 5.6 5c2 0 3.4 1.1 4.4 2.6C11 6.1 12.4 5 14.4 5c3.3 0 5 3.6 3.4 6.8C19.5 16.1 12 21 12 21z" />
    </svg>
  );
}

export default function PostLikeButton({
  session,
  post,
  onPostChange,
}: PostLikeButtonProps) {
  const [trackedProps, setTrackedProps] = useState({
    id: post.id,
    liked: post.liked_by_me,
    count: post.like_count,
  });
  const [liked, setLiked] = useState(post.liked_by_me);
  const [count, setCount] = useState(post.like_count);
  const [inFlight, setInFlight] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (post.id !== trackedProps.id) {
    setTrackedProps({
      id: post.id,
      liked: post.liked_by_me,
      count: post.like_count,
    });
    setLiked(post.liked_by_me);
    setCount(post.like_count);
    setInFlight(false);
    setError(null);
  } else if (
    post.liked_by_me !== trackedProps.liked ||
    post.like_count !== trackedProps.count
  ) {
    setTrackedProps({
      id: post.id,
      liked: post.liked_by_me,
      count: post.like_count,
    });
    if (!inFlight) {
      setLiked(post.liked_by_me);
      setCount(post.like_count);
    }
  }

  const mountedRef = useRef(true);
  const epochRef = useRef(0);
  const postIdRef = useRef(post.id);
  const latestPostRef = useRef(post);
  const latestSessionRef = useRef(session);
  const onPostChangeRef = useRef(onPostChange);

  const inFlightRef = useRef(false);
  const serverLikedRef = useRef(post.liked_by_me);
  const serverCountRef = useRef(post.like_count);
  const desiredLikedRef = useRef(post.liked_by_me);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      epochRef.current += 1;
    };
  }, []);

  useEffect(() => {
    latestSessionRef.current = session;
    onPostChangeRef.current = onPostChange;
  }, [session, onPostChange]);

  useEffect(() => {
    latestPostRef.current = post;
  }, [post]);

  useEffect(() => {
    if (postIdRef.current !== post.id) {
      epochRef.current += 1;
      postIdRef.current = post.id;
      inFlightRef.current = false;
      serverLikedRef.current = post.liked_by_me;
      serverCountRef.current = post.like_count;
      desiredLikedRef.current = post.liked_by_me;
      return;
    }
    if (!inFlightRef.current) {
      serverLikedRef.current = post.liked_by_me;
      serverCountRef.current = post.like_count;
      desiredLikedRef.current = post.liked_by_me;
    }
  }, [post.id, post.liked_by_me, post.like_count]);

  async function flush() {
    if (inFlightRef.current) return;

    const requestPostId = postIdRef.current;
    const requestEpoch = epochRef.current;
    inFlightRef.current = true;
    setInFlight(true);
    let serverChanged = false;

    try {
      while (desiredLikedRef.current !== serverLikedRef.current) {
        const targetLiked = desiredLikedRef.current;

        if (targetLiked) {
          const updated = await likePost(
            latestSessionRef.current,
            requestPostId,
          );
          if (
            !mountedRef.current ||
            epochRef.current !== requestEpoch ||
            postIdRef.current !== requestPostId
          ) {
            return;
          }
          latestPostRef.current = updated;
          serverLikedRef.current = updated.liked_by_me;
          serverCountRef.current = updated.like_count;
          serverChanged = true;
        } else {
          await unlikePost(latestSessionRef.current, requestPostId);
          if (
            !mountedRef.current ||
            epochRef.current !== requestEpoch ||
            postIdRef.current !== requestPostId
          ) {
            return;
          }
          const nextServerCount = serverLikedRef.current
            ? Math.max(0, serverCountRef.current - 1)
            : serverCountRef.current;
          serverLikedRef.current = false;
          serverCountRef.current = nextServerCount;
          latestPostRef.current = {
            ...latestPostRef.current,
            liked_by_me: false,
            like_count: nextServerCount,
          };
          serverChanged = true;
        }

        if (desiredLikedRef.current === targetLiked) {
          break;
        }

        setLiked(desiredLikedRef.current);
        setCount(
          computeOptimisticCount(
            serverLikedRef.current,
            serverCountRef.current,
            desiredLikedRef.current,
          ),
        );
      }

      if (
        !mountedRef.current ||
        epochRef.current !== requestEpoch ||
        postIdRef.current !== requestPostId
      ) {
        return;
      }

      inFlightRef.current = false;
      setInFlight(false);
      setLiked(serverLikedRef.current);
      setCount(serverCountRef.current);
      if (serverChanged) {
        onPostChangeRef.current?.(latestPostRef.current);
      }
    } catch (err) {
      if (
        !mountedRef.current ||
        epochRef.current !== requestEpoch ||
        postIdRef.current !== requestPostId
      ) {
        return;
      }
      desiredLikedRef.current = serverLikedRef.current;
      inFlightRef.current = false;
      setInFlight(false);
      setLiked(serverLikedRef.current);
      setCount(serverCountRef.current);
      setError(
        socialInteractionErrorText(err, "like", "Could not update like."),
      );
      if (serverChanged) {
        onPostChangeRef.current?.(latestPostRef.current);
      }
    }
  }

  function handleClick() {
    const nextDesired = !desiredLikedRef.current;
    desiredLikedRef.current = nextDesired;
    setError(null);
    setLiked(nextDesired);
    setCount(
      computeOptimisticCount(
        serverLikedRef.current,
        serverCountRef.current,
        nextDesired,
      ),
    );
    if (!inFlightRef.current) {
      void flush();
    }
  }

  const actionLabel = liked ? "Unlike post" : "Like post";
  const ariaLabel = `${actionLabel} (${formatLikeCountLabel(count)})`;

  return (
    <div className="post-like">
      <button
        type="button"
        className={`post-like-btn${liked ? " post-like-btn--liked" : ""}`}
        aria-pressed={liked}
        aria-label={ariaLabel}
        onClick={handleClick}
      >
        <HeartIcon />
        <span className="post-like-btn__label">{liked ? "Liked" : "Like"}</span>
        <span className="post-like-btn__count">{count}</span>
      </button>

      {error && (
        <p className="post-like__error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
