function requireHttpsUrl(value, label) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`A public HTTPS ${label} URL is required.`);
  }
  if (url.protocol !== "https:" || url.username || url.password) {
    throw new Error(`The ${label} URL must use public HTTPS.`);
  }
  return url.href;
}

export function buildMemeWebhookPayload(platform, { mediaUrl, title, caption, shareUrl = "" }) {
  const image = requireHttpsUrl(mediaUrl, "media");
  const safeTitle = typeof title === "string" ? title.trim().slice(0, 256) : "Meme";
  const safeCaption = typeof caption === "string" ? caption.trim().slice(0, 1900) : "";
  const share = shareUrl ? requireHttpsUrl(shareUrl, "edit share") : "";

  if (platform === "discord") {
    return {
      content: safeCaption,
      embeds: [{
        title: safeTitle,
        ...(share ? { url: share } : {}),
        image: { url: image },
      }],
    };
  }
  if (platform === "slack") {
    return {
      text: safeCaption || safeTitle,
      blocks: [
        {
          type: "section",
          text: { type: "mrkdwn", text: safeCaption || safeTitle },
        },
        {
          type: "image",
          image_url: image,
          alt_text: safeTitle || "Meme",
        },
        ...(share
          ? [{
              type: "context",
              elements: [{ type: "mrkdwn", text: `<${share}|Edit this meme>` }],
            }]
          : []),
      ],
    };
  }
  throw new Error("Choose Discord or Slack to create a webhook payload.");
}
