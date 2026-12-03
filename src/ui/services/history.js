const HISTORY_STORAGE_KEY = "memes:history:v1";
const MAX_HISTORY_ENTRIES = 100;
const HISTORY_ACTIONS = new Set([
  "clicked",
  "search",
  "edit",
  "similar",
  "favorite",
  "unfavorite",
  "shared",
  "share-link",
]);

function storedMediaUrl(value) {
  if (typeof value !== "string" || !value) return "";
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) ? url.href : "";
  } catch {
    return "";
  }
}

function normalizeItem(item) {
  if (!item || typeof item !== "object") return undefined;
  const provider = typeof item.provider === "string" ? item.provider.slice(0, 60) : "unknown";
  const imageUrl = storedMediaUrl(item.imageUrl);
  const posterUrl = storedMediaUrl(item.posterUrl);
  const pageUrl = storedMediaUrl(item.pageUrl);
  return {
    id: String(item.id ?? imageUrl ?? item.title ?? "media").slice(0, 200),
    title: typeof item.title === "string" ? item.title.slice(0, 200) : "Media item",
    provider,
    kind: typeof item.kind === "string" ? item.kind.slice(0, 20) : "gif",
    ...(imageUrl ? { imageUrl } : {}),
    ...(posterUrl ? { posterUrl } : {}),
    ...(pageUrl ? { pageUrl } : {}),
    ...(typeof item.video === "boolean" ? { video: item.video } : {}),
    ...(Array.isArray(item.providers)
      ? { providers: item.providers.filter((value) => typeof value === "string").slice(0, 10) }
      : {}),
  };
}

function normalizeEntry(entry) {
  if (!entry || !HISTORY_ACTIONS.has(entry.action)) {
    throw new Error("This history entry is not supported.");
  }
  const timestamp = Number.isFinite(entry.timestamp) &&
      Number.isFinite(new Date(entry.timestamp).getTime())
    ? entry.timestamp
    : Date.now();
  const normalized = {
    id: typeof entry.id === "string"
      ? entry.id
      : globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    action: entry.action,
    timestamp,
    ...(entry.item ? { item: normalizeItem(entry.item) } : {}),
    ...(typeof entry.query === "string" && entry.query.trim()
      ? { query: entry.query.trim().slice(0, 200) }
      : {}),
    ...(typeof entry.kind === "string" ? { kind: entry.kind.slice(0, 20) } : {}),
    ...(typeof entry.locale === "string" ? { locale: entry.locale.slice(0, 20) } : {}),
    ...(Array.isArray(entry.providers)
      ? { providers: entry.providers.filter((provider) => typeof provider === "string").slice(0, 10) }
      : {}),
    ...(entry.resultsLayout === "unified" ? { resultsLayout: "unified" } : {}),
    ...(entry.paginationMode === "paged" ? { paginationMode: "paged" } : {}),
  };
  return normalized;
}

export function readHistory() {
  const serialized = globalThis.localStorage.getItem(HISTORY_STORAGE_KEY);
  if (!serialized) return [];
  const parsed = JSON.parse(serialized);
  if (!Array.isArray(parsed)) throw new Error("Saved history has an invalid format.");
  return parsed.slice(0, MAX_HISTORY_ENTRIES).map(normalizeEntry);
}

export function saveHistory(entries) {
  const normalized = entries.slice(0, MAX_HISTORY_ENTRIES).map(normalizeEntry);
  globalThis.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(normalized));
  return normalized;
}

export function removeHistory() {
  globalThis.localStorage.removeItem(HISTORY_STORAGE_KEY);
}

export function createHistoryEntry(entry) {
  return normalizeEntry(entry);
}
