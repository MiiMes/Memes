function escapeXml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&apos;",
  })[character]);
}

function safeColor(value, fallback) {
  return /^#[\da-f]{3,8}$/i.test(value ?? "") ? value : fallback;
}

function safeFontFamily(value) {
  return /^[\w\s,"'-]+$/.test(value ?? "") ? value : 'Impact, "Arial Black", sans-serif';
}

function blobDataUrl(blob) {
  return blob.arrayBuffer().then((buffer) => {
    const bytes = new Uint8Array(buffer);
    let binary = "";
    for (let offset = 0; offset < bytes.length; offset += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
    }
    return `data:${blob.type || "application/octet-stream"};base64,${btoa(binary)}`;
  });
}

function svgTextLayer(layer, width, height, defaultFontSize) {
  if (layer.kind === "image" || !String(layer.text ?? "").trim()) return "";
  const lines = String(layer.text).split(/\r?\n/).slice(0, 20);
  const fontSize = Math.max(8, Math.min(height * 0.3, Number(layer.fontSizePercent ?? defaultFontSize) * height / 100));
  const x = Math.max(0, Math.min(1, Number(layer.x ?? 0.5))) * width;
  const y = layer.position === "top"
    ? fontSize * 0.72
    : layer.position === "bottom"
      ? height - fontSize * 0.72 - fontSize * (lines.length - 1) * 1.15
      : Math.max(0, Math.min(1, Number(layer.y ?? 0.5))) * height;
  const anchor = layer.align === "left" ? "start" : layer.align === "right" ? "end" : "middle";
  const transform = [
    layer.rotation ? `rotate(${Number(layer.rotation)} ${x} ${y})` : "",
    layer.skewX || layer.skewY
      ? `matrix(1 ${Number(layer.skewY) || 0} ${Number(layer.skewX) || 0} 1 0 0)`
      : "",
  ].filter(Boolean).join(" ");
  const text = lines.map((line, index) =>
    `<tspan x="${x}" dy="${index ? fontSize * 1.15 : 0}">${escapeXml(line)}</tspan>`,
  ).join("");
  return `<text x="${x}" y="${y}" text-anchor="${anchor}" dominant-baseline="middle" font-family="${escapeXml(safeFontFamily(layer.fontFamily))}" font-size="${fontSize}" font-weight="${Math.max(100, Math.min(1000, Number(layer.fontWeight) || 900))}" fill="${safeColor(layer.color, "#ffffff")}" stroke="${safeColor(layer.strokeColor, "#000000")}" stroke-width="${Math.max(0, Math.min(fontSize * 0.3, Number(layer.strokeWidth) || fontSize * 0.12))}" stroke-linejoin="round" paint-order="stroke" opacity="${Math.max(0, Math.min(1, Number(layer.opacity ?? 1)))}" ${transform ? `transform="${transform}"` : ""}>${text}</text>`;
}

export function renderMemeSvg(imageDataUrl, {
  width,
  height,
  textLayers = [],
  fontSizePercent = 8,
  brightness = 100,
  contrast = 100,
  flipX = false,
}) {
  const safeWidth = Math.max(1, Math.floor(Number(width) || 1));
  const safeHeight = Math.max(1, Math.floor(Number(height) || 1));
  const imageTransform = flipX ? `translate(${safeWidth} 0) scale(-1 1)` : "";
  const captions = textLayers.map((layer) =>
    svgTextLayer(layer, safeWidth, safeHeight, fontSizePercent),
  ).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${safeWidth}" height="${safeHeight}" viewBox="0 0 ${safeWidth} ${safeHeight}"><image href="${escapeXml(imageDataUrl)}" x="0" y="0" width="${safeWidth}" height="${safeHeight}" preserveAspectRatio="none" style="filter:brightness(${Math.max(0, Math.min(300, Number(brightness) || 100))}%) contrast(${Math.max(0, Math.min(300, Number(contrast) || 100))}%)" transform="${imageTransform}"/>${captions}</svg>`;
}

export async function createMemeSvg(sourceBlob, options) {
  if (!(sourceBlob instanceof Blob) || !sourceBlob.type.startsWith("image/")) {
    throw new Error("SVG export requires a still image source.");
  }
  if (sourceBlob.size > 20 * 1024 * 1024) throw new Error("SVG source images must be 20 MB or smaller.");
  const dataUrl = await blobDataUrl(sourceBlob);
  return new Blob([renderMemeSvg(dataUrl, options)], { type: "image/svg+xml;charset=utf-8" });
}
