import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import type { AuthSession } from "../lib/auth";
import {
  applyOptimisticReaction,
  REACTION_KEYS,
  REACTION_META,
  socialInteractionErrorText,
  type ReactionCounts,
  type ReactionKey,
} from "../lib/social";
import {
  removeCommentReaction,
  removePostReaction,
  setCommentReaction,
  setPostReaction,
} from "../services/socialService";
import "./ReactionBar.css";

export type ReactionTargetKind = "post" | "comment";

export type ReactionUpdate = {
  reactions: ReactionCounts;
  my_reaction: ReactionKey | null;
};

export type ReactionBarProps = {
  session: AuthSession;
  targetKind: ReactionTargetKind;
  targetId: string;
  reactions: ReactionCounts;
  myReaction: ReactionKey | null;
  onReactionsChange?: (next: ReactionUpdate) => void;
  /** "inline" (default) renders summary pills + trigger in one compact row; "split" renders summary strip above a bordered action bar. */
  layout?: "inline" | "split";
  /** Optional content rendered on the right side of the summary row (e.g. muted comment count link) in "split" layout. */
  summaryEnd?: ReactNode;
  /** Optional sibling buttons in the action bar (e.g. Comment button) in "split" layout. */
  actionSlot?: ReactNode;
};

function serializeReactionCounts(counts: ReactionCounts): string {
  return REACTION_KEYS.map((key) => counts[key] ?? 0).join(",");
}

function parseReactionCounts(serialized: string): ReactionCounts {
  const parts = serialized.split(",");
  const counts: ReactionCounts = {};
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

function NeutralReactIcon() {
  return (
    <svg
      className="reaction-bar__neutral-icon"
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
      <circle cx="11" cy="13" r="8" />
      <path d="M8 14.5c.8 1.2 1.9 1.8 3 1.8s2.2-.6 3-1.8" />
      <circle cx="8.5" cy="11" r="0.8" fill="currentColor" stroke="none" />
      <circle cx="13.5" cy="11" r="0.8" fill="currentColor" stroke="none" />
      <path d="M18 3v4" />
      <path d="M16 5h4" />
    </svg>
  );
}

export default function ReactionBar({
  session,
  targetKind,
  targetId,
  reactions: reactionsProp,
  myReaction: myReactionProp,
  onReactionsChange,
  layout = "inline",
  summaryEnd,
  actionSlot,
}: ReactionBarProps) {
  const reactionsKey = serializeReactionCounts(reactionsProp);
  const targetCompositeKey = `${targetKind}:${targetId}`;

  const [trackedProps, setTrackedProps] = useState({
    key: targetCompositeKey,
    myReaction: myReactionProp,
    reactionsKey,
  });
  const [myReaction, setMyReaction] = useState<ReactionKey | null>(
    myReactionProp,
  );
  const [reactions, setReactions] = useState<ReactionCounts>(reactionsProp);
  const [inFlight, setInFlight] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [focusedIndex, setFocusedIndex] = useState(0);

  if (targetCompositeKey !== trackedProps.key) {
    setTrackedProps({
      key: targetCompositeKey,
      myReaction: myReactionProp,
      reactionsKey,
    });
    setMyReaction(myReactionProp);
    setReactions(reactionsProp);
    setInFlight(false);
    setError(null);
    setOpen(false);
    setFocusedIndex(0);
  } else if (
    myReactionProp !== trackedProps.myReaction ||
    reactionsKey !== trackedProps.reactionsKey
  ) {
    setTrackedProps({
      key: targetCompositeKey,
      myReaction: myReactionProp,
      reactionsKey,
    });
    if (!inFlight) {
      setMyReaction(myReactionProp);
      setReactions(reactionsProp);
    }
  }

  const mountedRef = useRef(true);
  const epochRef = useRef(0);
  const targetKeyRef = useRef(targetCompositeKey);
  const targetKindRef = useRef(targetKind);
  const targetIdRef = useRef(targetId);
  const latestSessionRef = useRef(session);
  const onReactionsChangeRef = useRef(onReactionsChange);

  const inFlightRef = useRef(false);
  const serverReactionRef = useRef<ReactionKey | null>(myReactionProp);
  const serverCountsRef = useRef<ReactionCounts>(reactionsProp);
  const desiredReactionRef = useRef<ReactionKey | null>(myReactionProp);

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
    onReactionsChangeRef.current = onReactionsChange;
  }, [session, onReactionsChange]);

  useEffect(() => {
    const nextCounts = parseReactionCounts(reactionsKey);
    if (targetKeyRef.current !== targetCompositeKey) {
      epochRef.current += 1;
      targetKeyRef.current = targetCompositeKey;
      targetKindRef.current = targetKind;
      targetIdRef.current = targetId;
      inFlightRef.current = false;
      serverReactionRef.current = myReactionProp;
      serverCountsRef.current = nextCounts;
      desiredReactionRef.current = myReactionProp;
      return;
    }
    if (!inFlightRef.current) {
      serverReactionRef.current = myReactionProp;
      serverCountsRef.current = nextCounts;
      desiredReactionRef.current = myReactionProp;
    }
  }, [targetCompositeKey, targetKind, targetId, myReactionProp, reactionsKey]);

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

    const requestKind = targetKindRef.current;
    const requestTargetId = targetIdRef.current;
    const requestKey = targetKeyRef.current;
    const requestEpoch = epochRef.current;
    inFlightRef.current = true;
    setInFlight(true);
    let serverChanged = false;

    try {
      while (desiredReactionRef.current !== serverReactionRef.current) {
        const targetReaction = desiredReactionRef.current;

        if (targetReaction !== null) {
          const updated =
            requestKind === "post"
              ? await setPostReaction(
                  latestSessionRef.current,
                  requestTargetId,
                  targetReaction,
                )
              : await setCommentReaction(
                  latestSessionRef.current,
                  requestTargetId,
                  targetReaction,
                );
          if (
            !mountedRef.current ||
            epochRef.current !== requestEpoch ||
            targetKeyRef.current !== requestKey
          ) {
            return;
          }
          serverReactionRef.current = updated.my_reaction;
          serverCountsRef.current = updated.reactions;
          serverChanged = true;
        } else {
          if (requestKind === "post") {
            await removePostReaction(latestSessionRef.current, requestTargetId);
          } else {
            await removeCommentReaction(
              latestSessionRef.current,
              requestTargetId,
            );
          }
          if (
            !mountedRef.current ||
            epochRef.current !== requestEpoch ||
            targetKeyRef.current !== requestKey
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
        targetKeyRef.current !== requestKey
      ) {
        return;
      }

      inFlightRef.current = false;
      setInFlight(false);
      setMyReaction(serverReactionRef.current);
      setReactions(serverCountsRef.current);
      if (serverChanged) {
        onReactionsChangeRef.current?.({
          reactions: serverCountsRef.current,
          my_reaction: serverReactionRef.current,
        });
      }
    } catch (err) {
      if (
        !mountedRef.current ||
        epochRef.current !== requestEpoch ||
        targetKeyRef.current !== requestKey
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
          requestKind === "post" ? "post_reaction" : "comment_reaction",
          "Could not update reaction.",
        ),
      );
      if (serverChanged) {
        onReactionsChangeRef.current?.({
          reactions: serverCountsRef.current,
          my_reaction: serverReactionRef.current,
        });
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
      openMenu(
        myReaction
          ? REACTION_KEYS.indexOf(myReaction)
          : REACTION_KEYS.length - 1,
      );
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

  const triggerAriaLabel = myReaction
    ? `Change reaction (${REACTION_META[myReaction].label})`
    : "Add reaction";

  const summaryPills =
    activeReactions.length > 0 ? (
      <div className="reaction-bar__summary">
        {activeReactions.map(({ key, count }) => {
          const selected = myReaction === key;
          const tintClass =
            key === "like"
              ? " reaction-bar__pill--like"
              : key === "love"
                ? " reaction-bar__pill--love"
                : "";
          return (
            <button
              key={key}
              type="button"
              className={`reaction-bar__pill${tintClass}${selected ? " reaction-bar__pill--active" : ""}`}
              aria-pressed={selected}
              aria-label={reactionPillAriaLabel(key, count, selected)}
              onClick={() => handleChooseReaction(key)}
            >
              <span className="reaction-bar__emoji" aria-hidden="true">
                {REACTION_META[key].emoji}
              </span>
              <span className="reaction-bar__count">{count}</span>
            </button>
          );
        })}
      </div>
    ) : null;

  const activeTriggerTintClass =
    myReaction === "like"
      ? " reaction-bar__trigger--like"
      : myReaction === "love"
        ? " reaction-bar__trigger--love"
        : "";

  const pickerControl = (
    <div className="reaction-bar__picker-wrap" ref={containerRef}>
      <button
        ref={triggerRef}
        type="button"
        className={`reaction-bar__trigger${layout === "split" ? " reaction-bar__trigger--action" : ""}${myReaction ? ` reaction-bar__trigger--active${activeTriggerTintClass}` : ""}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={triggerAriaLabel}
        title={
          myReaction
            ? `Your reaction: ${REACTION_META[myReaction].label}`
            : "Add reaction"
        }
        onClick={handleTriggerClick}
        onKeyDown={handleTriggerKeyDown}
      >
        {myReaction ? (
          <>
            <span className="reaction-bar__emoji" aria-hidden="true">
              {REACTION_META[myReaction].emoji}
            </span>
            <span className="reaction-bar__trigger-label">
              {REACTION_META[myReaction].label}
            </span>
          </>
        ) : (
          <>
            <NeutralReactIcon />
            {layout === "split" && (
              <span className="reaction-bar__trigger-label">React</span>
            )}
          </>
        )}
      </button>

      {open && (
        <div
          className={`reaction-bar__menu${layout === "split" ? " reaction-bar__menu--above" : ""}`}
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
                className={`reaction-bar__option${selected ? " reaction-bar__option--selected" : ""}`}
                onClick={() => handleSelectFromMenu(key)}
              >
                <span aria-hidden="true">{REACTION_META[key].emoji}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );

  if (layout === "split") {
    return (
      <div className="reaction-bar reaction-bar--split">
        {(summaryPills || summaryEnd) && (
          <div className="reaction-bar__summary-strip">
            <div className="reaction-bar__summary-start">{summaryPills}</div>
            {summaryEnd && (
              <div className="reaction-bar__summary-end">{summaryEnd}</div>
            )}
          </div>
        )}

        <div className="reaction-bar__action-bar">
          {pickerControl}
          {actionSlot}
        </div>

        {error && (
          <p className="reaction-bar__error" role="alert">
            {error}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="reaction-bar">
      <div className="reaction-bar__row">
        {summaryPills}
        {pickerControl}
      </div>

      {error && (
        <p className="reaction-bar__error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
