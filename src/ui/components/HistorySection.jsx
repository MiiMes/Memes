import { MediaCard } from "./MediaComponents.jsx";

const ACTION_LABELS = {
  clicked: "Clicked",
  search: "Searched",
  edit: "Opened editor",
  similar: "Found similar",
  favorite: "Added favorite",
  unfavorite: "Removed favorite",
  shared: "Shared",
  "share-link": "Copied share link",
};

function formatTimestamp(timestamp) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(timestamp);
}

export function HistorySection({
  entries,
  error = "",
  onClear,
  onRepeatSearch,
  isFavorite,
  onToggleFavorite,
  onEdit,
  onFindSimilar,
}) {
  return (
    <section className="history-section" aria-labelledby="history-heading">
      <header className="section-heading">
        <div>
          <p className="eyebrow dark-eyebrow">ON THIS DEVICE</p>
          <h2 id="history-heading">History</h2>
        </div>
        <span className="history-count">{entries.length} recent {entries.length === 1 ? "activity" : "activities"}</span>
        <button
          className="meme-editor-secondary"
          type="button"
          onClick={onClear}
          disabled={!entries.length}
        >
          Clear history
        </button>
      </header>
      <p className="history-note">
        Searches, clicked media, editor actions, and shares are saved in this browser only. Media files are not stored in history.
      </p>
      {error && <p className="favorites-storage-error" role="status">{error}</p>}
      {entries.length ? (
        <div className="history-grid">
          {entries.map((entry) => (
            <article className="history-entry" key={entry.id}>
              <p className="history-entry-meta">
                <strong>{ACTION_LABELS[entry.action] ?? "Activity"}</strong>
                <time dateTime={new Date(entry.timestamp).toISOString()}>
                  {formatTimestamp(entry.timestamp)}
                </time>
              </p>
              {entry.item?.imageUrl ? (
                <MediaCard
                  item={entry.item}
                  copyOnClick={!entry.item.video && entry.item.kind !== "clip"}
                  isFavorite={isFavorite(entry.item)}
                  onToggleFavorite={onToggleFavorite}
                  onEdit={onEdit}
                  onFindSimilar={onFindSimilar}
                />
              ) : entry.query ? (
                <button
                  className="history-query"
                  type="button"
                  onClick={() => onRepeatSearch(entry)}
                >
                  <span>{entry.query}</span>
                  <span aria-hidden="true">↗</span>
                </button>
              ) : (
                <div className="history-placeholder">
                  {entry.item?.title ?? "Shared media"}
                </div>
              )}
              {entry.item && (
                <p className="history-entry-title">
                  {entry.item.title} · {entry.item.provider}
                </p>
              )}
            </article>
          ))}
        </div>
      ) : (
        <div className="empty-state history-empty">
          <p>Your searches and interactions will appear here.</p>
          <a href="#/">Start searching <span aria-hidden="true">↗</span></a>
        </div>
      )}
    </section>
  );
}
