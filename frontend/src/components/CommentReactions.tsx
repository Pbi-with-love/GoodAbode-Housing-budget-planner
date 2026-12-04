import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import type { AuthSession } from "../lib/auth";
import {
  applyOptimisticReaction,
  REACTION_KEYS,
  REACTION_META,
  socialInteractionErrorText,
  type CommentReactionCounts,
  type ReactionKey,
  type SocialComment,
} from "../lib/social";
import {
  removeCommentReaction,
  setCommentReaction,
} from "../services/socialService";
import "./CommentReactions.css";

export type CommentReactionsProps = {
  session: AuthSession;
  comment: SocialComment;
  onCommentChange?: (updated: SocialComment) => void;
};

function serializeReactionCounts(counts: CommentReactionCounts): string {
  return REACTION_KEYS.map((key) => counts[key] ?? 0).join(",");
}

function parseReactionCounts(serialized: string): CommentReactionCounts {
  const parts = serialized.split(",");
  const counts: CommentReactionCounts = {};
  REACTION_KEYS.forEach((key, index) => {
    const value = Number(parts[index] ?? 0);
    if (value > 0) {
      counts[key] = value;
    }
  });
  return counts;
}

function reactionPillAriaLabel(
  key: ReactionKey,
  count: number,
  selected: boolean,
): string {
  const label = REACTION_META[key].label;
  const countText = count === 1 ? "1 reaction" : `${count} reactions`;
  return selected ? `${label}: ${countText}, selected` : `${label}: ${countText}`;
}

export default function CommentReactions({
  session,
  comment,
  onCommentChange,
}: CommentReactionsProps) {
  const reactionsKey = serializeReactionCounts(comment.reactions);

  const [trackedProps, setTrackedProps] = useState({
    id: comment.id,
    myReaction: comment.my_reaction,
    reactionsKey,
  });
  const [myReaction, setMyReaction] = useState<ReactionKey | null>(
    comment.my_reaction,
  );
  const [reactions, setReactions] = useState<CommentReactionCounts>(
    comment.reactions,
  );
  const [inFlight, setInFlight] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [focusedIndex, setFocusedIndex] = useState(0);

  if (comment.id !== trackedProps.id) {
    setTrackedProps({
      id: comment.id,
      myReaction: comment.my_reaction,
      reactionsKey,
    });
    setMyReaction(comment.my_reaction);
    setReactions(comment.reactions);
    setInFlight(false);
    setError(null);
    setOpen(false);
    setFocusedIndex(0);
  } else if (
    comment.my_reaction !== trackedProps.myReaction ||
    reactionsKey !== trackedProps.reactionsKey
  ) {
    setTrackedProps({
      id: comment.id,
      myReaction: comment.my_reaction,
      reactionsKey,
    });
    if (!inFlight) {
      setMyReaction(comment.my_reaction);
      setReactions(comment.reactions);
    }
  }

  const mountedRef = useRef(true);
  const epochRef = useRef(0);
  const commentIdRef = useRef(comment.id);
  const latestCommentRef = useRef(comment);
  const latestSessionRef = useRef(session);
  const onCommentChangeRef = useRef(onCommentChange);

  const inFlightRef = useRef(false);
  const serverReactionRef = useRef<ReactionKey | null>(comment.my_reaction);
  const serverCountsRef = useRef<CommentReactionCounts>(comment.reactions);
  const desiredReactionRef = useRef<ReactionKey | null>(comment.my_reaction);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      epochRef.current += 1;
    };
  }, []);

  useEffect(() => {
    latestSessionRef.current = session;
    onCommentChangeRef.current = onCommentChange;
  }, [session, onCommentChange]);

  useEffect(() => {
    latestCommentRef.current = comment;
  }, [comment]);

  useEffect(() => {
    const nextCounts = parseReactionCounts(reactionsKey);
    if (commentIdRef.current !== comment.id) {
      epochRef.current += 1;
      commentIdRef.current = comment.id;
      inFlightRef.current = false;
      serverReactionRef.current = comment.my_reaction;
      serverCountsRef.current = nextCounts;
      desiredReactionRef.current = comment.my_reaction;
      return;
    }
    if (!inFlightRef.current) {
      serverReactionRef.current = comment.my_reaction;
      serverCountsRef.current = nextCounts;
      desiredReactionRef.current = comment.my_reaction;
    }
  }, [comment.id, comment.my_reaction, reactionsKey]);

  useEffect(() => {
    if (!open) return;
    optionRefs.current[focusedIndex]?.focus();
  }, [open, focusedIndex]);

  useEffect(() => {
    if (!open) return;
    function handleOutsideMouseDown(event: MouseEvent) {
      const target = event.target as Node | null;
      if (
        containerRef.current &&
        target &&
        !containerRef.current.contains(target)
      ) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutsideMouseDown);
    return () => {
      document.removeEventListener("mousedown", handleOutsideMouseDown);
    };
  }, [open]);

  async function flush() {
    if (inFlightRef.current) return;

    const requestCommentId = commentIdRef.current;
    const requestEpoch = epochRef.current;
    inFlightRef.current = true;
    setInFlight(true);
    let serverChanged = false;

    try {
      while (desiredReactionRef.current !== serverReactionRef.current) {
        const targetReaction = desiredReactionRef.current;

        if (targetReaction !== null) {
          const updated = await setCommentReaction(
            latestSessionRef.current,
            requestCommentId,
            targetReaction,
          );
          if (
            !mountedRef.current ||
            epochRef.current !== requestEpoch ||
            commentIdRef.current !== requestCommentId
          ) {
            return;
          }
          latestCommentRef.current = updated;
          serverReactionRef.current = updated.my_reaction;
          serverCountsRef.current = updated.reactions;
          serverChanged = true;
        } else {
          await removeCommentReaction(
            latestSessionRef.current,
            requestCommentId,
          );
          if (
            !mountedRef.current ||
            epochRef.current !== requestEpoch ||
            commentIdRef.current !== requestCommentId
          ) {
            return;
          }
          const nextServerReactions = applyOptimisticReaction(
            serverCountsRef.current,
            serverReactionRef.current,
            null,
          );
          serverReactionRef.current = null;
          serverCountsRef.current = nextServerReactions;
          latestCommentRef.current = {
            ...latestCommentRef.current,
            reactions: nextServerReactions,
            my_reaction: null,
          };
          serverChanged = true;
        }

        if (desiredReactionRef.current === targetReaction) {
          break;
        }

        setMyReaction(desiredReactionRef.current);
        setReactions(
          applyOptimisticReaction(
            serverCountsRef.current,
            serverReactionRef.current,
            desiredReactionRef.current,
          ),
        );
      }

      if (
        !mountedRef.current ||
        epochRef.current !== requestEpoch ||
        commentIdRef.current !== requestCommentId
      ) {
        return;
      }

      inFlightRef.current = false;
      setInFlight(false);
      setMyReaction(serverReactionRef.current);
      setReactions(serverCountsRef.current);
      if (serverChanged) {
        onCommentChangeRef.current?.(latestCommentRef.current);
      }
    } catch (err) {
      if (
        !mountedRef.current ||
        epochRef.current !== requestEpoch ||
        commentIdRef.current !== requestCommentId
      ) {
        return;
      }
      desiredReactionRef.current = serverReactionRef.current;
      inFlightRef.current = false;
      setInFlight(false);
      setMyReaction(serverReactionRef.current);
      setReactions(serverCountsRef.current);
      setError(
        socialInteractionErrorText(
          err,
          "reaction",
          "Could not update reaction.",
        ),
      );
      if (serverChanged) {
        onCommentChangeRef.current?.(latestCommentRef.current);
      }
    }
  }

  function handleChooseReaction(key: ReactionKey) {
    const nextDesired: ReactionKey | null =
      desiredReactionRef.current === key ? null : key;
    desiredReactionRef.current = nextDesired;
    setError(null);
    setMyReaction(nextDesired);
    setReactions(
      applyOptimisticReaction(
        serverCountsRef.current,
        serverReactionRef.current,
        nextDesired,
      ),
    );
    if (!inFlightRef.current) {
      void flush();
    }
  }

  function openMenu(initialIndex?: number) {
    const currentIndex = myReaction ? REACTION_KEYS.indexOf(myReaction) : 0;
    const nextIndex =
      initialIndex !== undefined
        ? initialIndex
        : currentIndex >= 0
          ? currentIndex
          : 0;
    setFocusedIndex(nextIndex);
    setOpen(true);
  }

  function handleTriggerClick() {
    if (open) {
      setOpen(false);
    } else {
      openMenu();
    }
  }

  function handleTriggerKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      openMenu();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      openMenu(myReaction ? REACTION_KEYS.indexOf(myReaction) : REACTION_KEYS.length - 1);
    }
  }

  function handleSelectFromMenu(key: ReactionKey) {
    setOpen(false);
    triggerRef.current?.focus();
    handleChooseReaction(key);
  }

  function handleMenuKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    switch (event.key) {
      case "ArrowRight":
      case "ArrowDown":
        event.preventDefault();
        setFocusedIndex((index) => (index + 1) % REACTION_KEYS.length);
        break;
      case "ArrowLeft":
      case "ArrowUp":
        event.preventDefault();
        setFocusedIndex(
          (index) => (index - 1 + REACTION_KEYS.length) % REACTION_KEYS.length,
        );
        break;
      case "Home":
        event.preventDefault();
        setFocusedIndex(0);
        break;
      case "End":
        event.preventDefault();
        setFocusedIndex(REACTION_KEYS.length - 1);
        break;
      case "Enter":
      case " ": {
        event.preventDefault();
        const activeOptionIndex = optionRefs.current.findIndex(
          (el) => el === document.activeElement,
        );
        const resolvedIndex =
          activeOptionIndex >= 0 ? activeOptionIndex : focusedIndex;
        const key = REACTION_KEYS[resolvedIndex];
        if (key) {
          handleSelectFromMenu(key);
        }
        break;
      }
      case "Escape":
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
        break;
      case "Tab":
        setOpen(false);
        break;
    }
  }

  const activeReactions = REACTION_KEYS.map((key, index) => ({
    key,
    count: reactions[key] ?? 0,
    index,
  }))
    .filter((entry) => entry.count > 0)
    .sort((a, b) => b.count - a.count || a.index - b.index);

  return (
    <div className="comment-reactions">
      <div className="comment-reactions__bar">
        {activeReactions.length > 0 && (
          <div className="comment-reactions__summary">
            {activeReactions.map(({ key, count }) => {
              const selected = myReaction === key;
              return (
                <button
                  key={key}
                  type="button"
                  className={`comment-reactions__pill${selected ? " comment-reactions__pill--active" : ""}`}
                  aria-pressed={selected}
                  aria-label={reactionPillAriaLabel(key, count, selected)}
                  onClick={() => handleChooseReaction(key)}
                >
                  <span className="comment-reactions__emoji" aria-hidden="true">
                    {REACTION_META[key].emoji}
                  </span>
                  <span className="comment-reactions__count">{count}</span>
                </button>
              );
            })}
          </div>
        )}

        <div className="comment-reactions__picker-wrap" ref={containerRef}>
          <button
            ref={triggerRef}
            type="button"
            className={`comment-reactions__trigger${myReaction ? " comment-reactions__trigger--active" : ""}`}
            aria-haspopup="menu"
            aria-expanded={open}
            onClick={handleTriggerClick}
            onKeyDown={handleTriggerKeyDown}
          >
            {myReaction && (
              <span className="comment-reactions__emoji" aria-hidden="true">
                {REACTION_META[myReaction].emoji}
              </span>
            )}
            <span>React</span>
          </button>

          {open && (
            <div
              className="comment-reactions__menu"
              role="menu"
              aria-label="Choose a reaction"
              onKeyDown={handleMenuKeyDown}
            >
              {REACTION_KEYS.map((key, index) => {
                const selected = myReaction === key;
                return (
                  <button
                    key={key}
                    ref={(el) => {
                      optionRefs.current[index] = el;
                    }}
                    type="button"
                    role="menuitemradio"
                    aria-checked={selected}
                    aria-label={REACTION_META[key].label}
                    title={REACTION_META[key].label}
                    tabIndex={focusedIndex === index ? 0 : -1}
                    className={`comment-reactions__option${selected ? " comment-reactions__option--selected" : ""}`}
                    onClick={() => handleSelectFromMenu(key)}
                  >
                    <span aria-hidden="true">{REACTION_META[key].emoji}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {error && (
        <p className="comment-reactions__error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
