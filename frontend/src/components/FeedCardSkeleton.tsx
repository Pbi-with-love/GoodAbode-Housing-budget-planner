import "./FeedCardSkeleton.css";

export default function FeedCardSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div className="feed-skeleton-list" aria-hidden="true">
      {Array.from({ length: count }, (_, idx) => (
        <div key={idx} className="feed-skeleton-card">
          <div className="feed-skeleton-card__header">
            <span className="feed-skeleton__block feed-skeleton__avatar" />
            <div className="feed-skeleton-card__meta">
              <span className="feed-skeleton__block feed-skeleton__line feed-skeleton__line--author" />
              <span className="feed-skeleton__block feed-skeleton__line feed-skeleton__line--time" />
            </div>
          </div>
          <div className="feed-skeleton-card__body">
            <span className="feed-skeleton__block feed-skeleton__line feed-skeleton__line--title" />
            <span className="feed-skeleton__block feed-skeleton__line feed-skeleton__line--full" />
            <span className="feed-skeleton__block feed-skeleton__line feed-skeleton__line--short" />
          </div>
          {idx === 0 && (
            <span className="feed-skeleton__block feed-skeleton__media" />
          )}
          <div className="feed-skeleton-card__actions">
            <span className="feed-skeleton__block feed-skeleton__action" />
            <span className="feed-skeleton__block feed-skeleton__action" />
          </div>
        </div>
      ))}
    </div>
  );
}
