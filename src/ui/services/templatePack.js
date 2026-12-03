const STORAGE_KEY = "memes:custom-template-pack:v1";
const MAX_INDEX_BYTES = 2 * 1024 * 1024;
const MAX_TEMPLATES = 100;

function normalizeTemplate(entry, index) {
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
    throw new Error(`Template ${index + 1} must be an object.`);
  }
  const imageUrl = String(entry.imageUrl ?? entry.url ?? "").trim();
  let url;
  try {
    url = new URL(imageUrl);
  } catch {
    throw new Error(`Template ${index + 1} needs an absolute HTTPS image URL.`);
  }
  if (url.protocol !== "https:" || url.username || url.password) {
    throw new Error(`Template ${index + 1} must use a public HTTPS image URL.`);
  }
  const title = String(entry.title ?? entry.name ?? `Template ${index + 1}`).trim().slice(0, 120);
  const kind = ["gif", "sticker", "clip"].includes(entry.kind) ? entry.kind : "gif";
  return {
    id: String(entry.id ?? url.href).slice(0, 200),
    title: title || `Template ${index + 1}`,
    imageUrl: url.href,
    provider: "custom",
    kind,
    tags: Array.isArray(entry.tags)
      ? entry.tags.filter((tag) => typeof tag === "string").slice(0, 12).map((tag) => tag.slice(0, 40))
      : [],
    ...(typeof entry.captionText === "string" ? { captionText: entry.captionText.slice(0, 500) } : {}),
  };
}

export function parseCustomTemplatePack(serialized) {
  if (typeof serialized !== "string" || new TextEncoder().encode(serialized).length > MAX_INDEX_BYTES) {
    throw new Error("The template index must be 2 MB or smaller.");
  }
  let parsed;
  try {
    parsed = JSON.parse(serialized);
  } catch (cause) {
    throw new Error(`The template index is not valid JSON. ${cause instanceof Error ? cause.message : ""}`);
  }
  const entries = Array.isArray(parsed) ? parsed : parsed?.templates;
  if (!Array.isArray(entries) || !entries.length || entries.length > MAX_TEMPLATES) {
    throw new Error(`The template index must contain between 1 and ${MAX_TEMPLATES} templates.`);
  }
  return entries.map(normalizeTemplate);
}

export function loadCustomTemplates() {
  try {
    const serialized = globalThis.localStorage.getItem(STORAGE_KEY);
    if (!serialized) return { templates: [], error: "" };
    const templates = JSON.parse(serialized);
    if (!Array.isArray(templates)) throw new Error("The saved template index is not a list.");
    return { templates: templates.slice(0, MAX_TEMPLATES).map(normalizeTemplate), error: "" };
  } catch (cause) {
    return {
      templates: [],
      error: `Custom templates could not be loaded. ${cause instanceof Error ? cause.message : String(cause)}`,
    };
  }
}

export function saveCustomTemplates(templates) {
  if (!Array.isArray(templates) || templates.length > MAX_TEMPLATES) {
    throw new Error(`The custom template library is limited to ${MAX_TEMPLATES} entries.`);
  }
  const normalized = templates.map(normalizeTemplate);
  globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
  return normalized;
}

export async function readCustomTemplateFile(file) {
  if (!(file instanceof Blob) || file.size > MAX_INDEX_BYTES) {
    throw new Error("Choose a JSON template index up to 2 MB.");
  }
  return parseCustomTemplatePack(await file.text());
}
