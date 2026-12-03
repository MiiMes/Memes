function requireHttps(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error("A public HTTPS image URL is required for a shareable snippet.");
  }
  if (url.protocol !== "https:" || url.username || url.password) {
    throw new Error("Snippet image URLs must use public HTTPS.");
  }
  return url.href;
}

function escapeMarkdown(value) {
  return value
    .replace(/[&<>]/g, (character) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
    })[character])
    .replace(/[\\`*_{}\[\]()#+\-.!|]/g, "\\$&");
}

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

export function createMemeSnippet(format, { imageUrl, title, caption, shareUrl = "" }) {
  const image = requireHttps(imageUrl);
  const safeCaption = String(caption ?? "").trim().slice(0, 500);
  const safeTitle = String(title || "Meme").trim().slice(0, 200);
  const alt = safeCaption || safeTitle || "Meme";
  let share = "";
  if (shareUrl) share = requireHttps(shareUrl);

  if (format === "markdown") {
    const imageMarkdown = `![${escapeMarkdown(alt)}](${image})`;
    return share
      ? `[${imageMarkdown}](${share})${safeCaption ? `\n\n${escapeMarkdown(safeCaption)}` : ""}`
      : imageMarkdown;
  }
  if (format === "html") {
    const imageTag = `<img src="${escapeHtml(image)}" alt="${escapeHtml(alt)}" loading="lazy">`;
    const linkedImage = share ? `<a href="${escapeHtml(share)}">${imageTag}</a>` : imageTag;
    return `<figure>${linkedImage}<figcaption>${escapeHtml(safeCaption || safeTitle)}</figcaption></figure>`;
  }
  throw new Error("Choose Markdown or HTML to create a meme snippet.");
}
