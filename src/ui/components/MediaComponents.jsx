import { useEffect, useRef, useState } from "react";
import {
  GIPHY_RATINGS,
  MEDIA_TYPES,
  PROVIDER_NAMES,
  PROVIDERS,
  TENOR_CONTENT_FILTERS,
} from "../constants/appConstants.js";
import { copyMediaToClipboard } from "../services/clipboard.js";
import { buildMediaAltText, recognizeLocalImageText } from "../services/mediaAccessibility.js";
import { useHistory } from "../hooks/useHistory.jsx";

export function MediaSwitch({ kind, setKind }) {
  return (
    <div className="media-switch" role="group" aria-label="Media type">
      {MEDIA_TYPES.map(([value, label]) => (
        <button
          className={kind === value ? "active" : ""}
          key={value}
          type="button"
          aria-pressed={kind === value}
          onClick={() => setKind(value)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

export function ProviderFilters({ providers, onToggle, className = "" }) {
  return (
    <div className={`provider-filters ${className}`} role="group" aria-label="Content providers">
      <span>SEARCH WITH</span>
      {PROVIDERS.map((provider) => (
        <label className={`provider-pill ${providers.includes(provider) ? "selected" : ""}`} key={provider}>
          <input
            type="checkbox"
            checked={providers.includes(provider)}
            onChange={() => onToggle(provider)}
          />
          <span className={`provider-dot ${provider}`} />
          {PROVIDER_NAMES[provider]}
        </label>
      ))}
    </div>
  );
}

export function MediaContentFilters({
  providers,
  giphyRating,
  setGiphyRating,
  tenorContentFilter,
  setTenorContentFilter,
  giphyRemoveLowContrast,
  setGiphyRemoveLowContrast,
}) {
  const hasGiphy = providers.includes("giphy");
  const hasTenor = providers.includes("tenor");
  const hasKlipy = providers.includes("klipy");
  if (!hasGiphy && !hasTenor && !hasKlipy) return null;

  return (
    <div className="media-content-filters" role="group" aria-label="Search and trending filters">
      <span className="media-content-filters-heading">FILTER RESULTS</span>
      {hasGiphy && (
        <>
          <label className="media-filter-select">
            <span>GIPHY rating</span>
            <select
              aria-label="GIPHY rating"
              value={giphyRating}
              onChange={(event) => setGiphyRating(event.target.value)}
            >
              {GIPHY_RATINGS.map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </label>
          <label className="media-filter-checkbox">
            <input
              type="checkbox"
              checked={giphyRemoveLowContrast}
              onChange={(event) => setGiphyRemoveLowContrast(event.target.checked)}
            />
            Exclude low-contrast
          </label>
        </>
      )}
      {hasTenor && (
        <label className="media-filter-select">
          <span>Tenor content filter</span>
          <select
            aria-label="Tenor content filter"
            value={tenorContentFilter}
            onChange={(event) => setTenorContentFilter(event.target.value)}
          >
            {TENOR_CONTENT_FILTERS.map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </label>
      )}
      {hasKlipy && (
        <span className="media-filter-note">KLIPY has no equivalent rating filter.</span>
      )}
    </div>
  );
}

export function MediaCard({
  item,
  onSelect,
  onImageError,
  cardRef,
  overlayAlwaysVisible = false,
  copyOnClick = false,
  isFavorite = false,
  onToggleFavorite,
  onEdit,
  onFindSimilar,
  similarityScore,
}) {
  const { recordHistory } = useHistory();
  const videoRef = useRef(null);
  const ocrSequenceRef = useRef(0);
  const copyFeedbackTimer = useRef(null);
  const [muted, setMuted] = useState(true);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [copyFeedback, setCopyFeedback] = useState(null);
  const [recognizedText, setRecognizedText] = useState("");

  useEffect(() => {
    setRecognizedText("");
    ocrSequenceRef.current += 1;
  }, [item]);

  async function recognizeImageText(event) {
    const requestId = ocrSequenceRef.current;
    try {
      const text = await recognizeLocalImageText(event.currentTarget);
      if (text && requestId === ocrSequenceRef.current) setRecognizedText(text);
    } catch {
      if (requestId === ocrSequenceRef.current) setRecognizedText("");
    }
  }

  useEffect(() => () => window.clearTimeout(copyFeedbackTimer.current), []);

  const playWithSound = () => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = false;
    setMuted(false);
    video.play().then(
      () => setAudioBlocked(false),
      () => {
        video.muted = true;
        setMuted(true);
        setAudioBlocked(true);
      },
    );
  };

  const muteVideo = () => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = true;
    setMuted(true);
  };

  function showCopyFeedback(feedback) {
    window.clearTimeout(copyFeedbackTimer.current);
    setCopyFeedback(feedback);
    if (feedback.tone !== "pending") {
      copyFeedbackTimer.current = window.setTimeout(() => setCopyFeedback(null), 2400);
    }
  }

  async function copyResult() {
    showCopyFeedback({ tone: "pending", message: "Copying…" });
    try {
      const copyFormat = await copyMediaToClipboard(item);
      const mediaName = item.kind === "sticker" ? "Sticker" : "GIF";
      const copyMessages = {
        "animated-embed": "GIF copied! Paste in Discord, Slack, or email.",
        "url-only": "GIF link copied! Paste to auto-embed.",
        "static-png": `${mediaName} copied as image!`,
      };

      showCopyFeedback({
        tone: "success",
        message: copyMessages[copyFormat.method] ?? `${mediaName} copied!`,
      });
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause);
      showCopyFeedback({ tone: "error", message: `Copy failed: ${message}` });
    }
  }

  function handleClick() {
    recordHistory({ action: "clicked", item });
    if (copyOnClick) {
      void copyResult();
    } else if (item.video) {
      playWithSound();
    } else {
      onSelect?.();
    }
  }

  const ariaLabel = copyOnClick
    ? `Copy ${item.title} to clipboard`
    : item.video ? `Play ${item.title} with sound` : `Search ${item.title}`;
  const canFavorite = item.kind === "gif" && Boolean(item.imageUrl) &&
    !item.video && typeof onToggleFavorite === "function";
  const canEdit = item.kind === "gif" && Boolean(item.imageUrl) &&
    !item.video && typeof onEdit === "function";
  const canFindSimilar = Boolean(item.imageUrl) && !item.video &&
    typeof onFindSimilar === "function";

  const content = item.video ? (
    <video
      ref={videoRef}
      src={item.imageUrl}
      poster={item.posterUrl || undefined}
      autoPlay
      muted={muted}
      loop
      playsInline
      aria-label={item.title}
    />
  ) : (
    item.imageUrl
      ? (
        <img
          src={item.imageUrl}
          alt={buildMediaAltText(item, recognizedText)}
          loading="lazy"
          onLoad={recognizeImageText}
          onError={onImageError}
        />
      )
      : <span className="media-placeholder">{item.title}</span>
  );
  return (
    <article className="media-card" ref={cardRef}>
      <button
        className={`media-button ${overlayAlwaysVisible ? "overlay-always-visible" : ""}`}
        onClick={handleClick}
        onMouseEnter={item.video ? playWithSound : undefined}
        onMouseLeave={item.video ? muteVideo : undefined}
        type="button"
        aria-label={ariaLabel}
        disabled={copyFeedback?.tone === "pending"}
      >
        {content}
        {typeof similarityScore === "number" && (
          <span className="similarity-score">{similarityScore}% visual match</span>
        )}
        {copyFeedback && (
          <span className={`copy-feedback ${copyFeedback.tone}`} role="status">
            {copyFeedback.message}
          </span>
        )}
        <span className="media-overlay">
          <span>{item.title}</span>
          {audioBlocked && <span>Click to enable sound</span>}
          <span className={`attribution ${item.provider}`}>
            {item.providers?.map((provider) => PROVIDER_NAMES[provider]).join(" + ") ??
              PROVIDER_NAMES[item.provider]}
          </span>
        </span>
      </button>
      {canFavorite && (
        <button
          className={`favorite-button ${isFavorite ? "active" : ""}`}
          type="button"
          aria-label={`${isFavorite ? "Remove" : "Add"} ${item.title} ${isFavorite ? "from" : "to"} favorites`}
          aria-pressed={isFavorite}
          title={isFavorite ? "Remove from favorites" : "Add to favorites"}
          onClick={() => {
            recordHistory({ action: isFavorite ? "unfavorite" : "favorite", item });
            onToggleFavorite(item);
          }}
        >
          <span aria-hidden="true">{isFavorite ? "♥" : "♡"}</span>
        </button>
      )}
      {canEdit && (
        <button
          className="edit-meme-button"
          type="button"
          aria-label={`Edit ${item.title} as a meme`}
          title="Edit meme"
          onClick={() => {
            recordHistory({ action: "edit", item });
            onEdit(item);
          }}
        >
          <span aria-hidden="true">✎</span>
        </button>
      )}
      {canFindSimilar && (
        <button
          className="similar-meme-button"
          type="button"
          aria-label={`Find images similar to ${item.title}`}
          title="Find similar images"
          onClick={() => {
            recordHistory({ action: "similar", item });
            onFindSimilar(item);
          }}
        >
          <span aria-hidden="true">⌕</span>
        </button>
      )}
    </article>
  );
}
