function cleanText(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

export function buildMediaAltText(item, recognizedText = "") {
  const title = cleanText(item?.title);
  const caption = cleanText(item?.captionText);
  const tags = Array.isArray(item?.tags)
    ? item.tags.map(cleanText).filter(Boolean).slice(0, 3).join(", ")
    : "";
  const providers = Array.isArray(item?.providers) ? item.providers : [item?.provider];
  const provider = providers.filter(Boolean).join(" and ");
  const kind = item?.kind === "sticker" ? "sticker" : item?.kind === "clip" || item?.video ? "video clip" : "GIF";
  const description = title || caption || tags || `Untitled ${kind}`;
  const details = [];
  if (caption && caption.toLocaleLowerCase() !== description.toLocaleLowerCase()) {
    details.push(`caption: ${caption}`);
  }
  if (tags && tags.toLocaleLowerCase() !== description.toLocaleLowerCase()) {
    details.push(`tags: ${tags}`);
  }
  const visibleText = cleanText(recognizedText);
  if (visibleText && visibleText.toLocaleLowerCase() !== description.toLocaleLowerCase()) {
    details.push(`text in image: “${visibleText}”`);
  }
  const source = provider ? ` from ${provider}` : "";
  return `${kind}${source}: ${description}${details.length ? `. ${details.join(". ")}` : ""}.`;
}

export async function recognizeLocalImageText(image) {
  if (typeof globalThis.TextDetector !== "function" || !image) return "";
  const detector = new globalThis.TextDetector();
  const detections = await detector.detect(image);
  return detections
    .map((detection) => cleanText(detection.rawValue))
    .filter(Boolean)
    .join(" ")
    .slice(0, 240);
}
