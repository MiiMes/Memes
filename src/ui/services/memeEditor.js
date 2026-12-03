import { decompressFrames, parseGIF } from "gifuct-js";
import * as gifencModule from "gifenc";

const gifenc = gifencModule.GIFEncoder ? gifencModule : gifencModule.default;
const { GIFEncoder, applyPalette, quantize } = gifenc;
const MAX_GIF_BYTES = 20 * 1024 * 1024;
const MAX_GIF_FRAMES = 120;
const MAX_GIF_PIXELS = 1_500_000;
const MAX_TOTAL_FRAME_PIXELS = 30_000_000;
const MAX_VIDEO_CLIP_MS = 10_000;
const VIDEO_FRAME_INTERVAL_MS = 100;
const MAX_CACHED_OVERLAY_IMAGES = 32;
const BAYER_4X4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

const overlayImageCache = new Map();

function getOverlayImage(dataUrl) {
  const cached = overlayImageCache.get(dataUrl);
  if (cached) return cached.image;
  const image = new globalThis.Image();
  const record = { image, promise: null };
  record.promise = new Promise((resolve, reject) => {
    image.onload = () => resolve(image);
    image.onerror = () => {
      overlayImageCache.delete(dataUrl);
      reject(new Error("A sticker image could not be decoded."));
    };
    image.src = dataUrl;
  });
  overlayImageCache.set(dataUrl, record);
  if (overlayImageCache.size > MAX_CACHED_OVERLAY_IMAGES) {
    const oldestKey = overlayImageCache.keys().next().value;
    if (oldestKey !== dataUrl) overlayImageCache.delete(oldestKey);
  }
  return image.complete && image.naturalWidth ? image : null;
}

export async function preloadMemeImageLayers(textLayers = []) {
  await Promise.all(textLayers
    .filter((layer) => layer.kind === "image" && typeof layer.imageDataUrl === "string")
    .map((layer) => {
      getOverlayImage(layer.imageDataUrl);
      return overlayImageCache.get(layer.imageDataUrl).promise;
    }));
}

function getCaptionLayout(context, text, position, width, height, fontSizePercent, style = {}) {
  const normalizedText = style.uppercase === false ? text.trim() : text.trim().toUpperCase();
  if (!normalizedText) return null;

  const fontSize = Math.max(12, Math.min(
    150,
    width * ((style.fontSizePercent ?? fontSizePercent) / 100),
    height * 0.22,
  ));
  const lineHeight = fontSize * Math.max(0.75, Math.min(2.5, style.lineSpacing ?? 1.08));
  const padding = style.boxEnabled
    ? fontSize * Math.max(0, Math.min(0.3, style.paddingPercent ?? 0.06))
    : 0;
  const boxWidth = style.boxEnabled
    ? width * Math.max(0.2, Math.min(0.96, style.boxWidthPercent ?? 0.8))
    : 0;
  const maxWidth = Math.max(1, style.boxEnabled
    ? boxWidth - padding * 2
    : width * (style.maxWidthPercent ?? 0.92));
  const x = (style.x ?? 0.5) * width;
  const y = style.y == null ? null : style.y * height;

  context.save();
  context.font = `${style.fontWeight ?? 900} ${fontSize}px ${style.fontFamily ?? 'Impact, "Arial Black", sans-serif'}`;
  const lines = [];
  let line = "";
  for (const word of normalizedText.split(/\s+/)) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && context.measureText(candidate).width > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  context.restore();

  const visibleLines = lines.slice(0, 3);
  if (lines.length > visibleLines.length) {
    visibleLines[visibleLines.length - 1] = `${visibleLines.at(-1)}…`;
  }
  const textWidth = Math.max(1, ...visibleLines.map((captionLine) => {
    context.save();
    context.font = `${style.fontWeight ?? 900} ${fontSize}px ${style.fontFamily ?? 'Impact, "Arial Black", sans-serif'}`;
    const measured = context.measureText(captionLine).width;
    context.restore();
    return measured;
  }));
  const pillPaddingX = style.captionStyle === "black-pill" || style.captionStyle === "white-pill"
    ? fontSize * 0.28
    : 0;
  const pillPaddingY = pillPaddingX ? fontSize * 0.12 : 0;
  const boxHeight = style.boxEnabled
    ? height * Math.max(0.08, Math.min(0.8, style.boxHeightPercent ?? 0.3))
    : 0;
  const centerY = y != null
    ? y
    : position === "top"
      ? fontSize * 0.72 + lineHeight * (visibleLines.length - 1) / 2
      : height - fontSize * 0.72 - lineHeight * (visibleLines.length - 1) / 2;
  const align = style.align ?? "center";
  const centerX = style.boxEnabled || (style.textPath && style.textPath !== "straight")
    ? x
    : align === "left"
    ? x + textWidth / 2
    : align === "right" ? x - textWidth / 2 : x;
  const centerYInBox = style.boxEnabled ? (y ?? height / 2) : centerY;
  const curveAngle = style.textPath === "circle"
    ? 360
    : Math.max(25, Math.min(180, style.curveAngle ?? 110));
  const curveRadius = style.textPath && style.textPath !== "straight"
    ? Math.max(fontSize * 1.2, textWidth / ((curveAngle * Math.PI) / 180))
    : 0;
  const curveHeight = style.textPath === "circle"
    ? curveRadius * 2 + fontSize + lineHeight * (visibleLines.length - 1)
    : curveRadius * (1 - Math.cos((curveAngle * Math.PI) / 360)) +
      fontSize + lineHeight * (visibleLines.length - 1);
  const curveOffsetY = style.textPath === "arc"
    ? curveRadius * (1 + Math.cos((curveAngle * Math.PI) / 360)) / 2
    : 0;

  return {
    lines: visibleLines,
    fontSize,
    lineHeight,
    maxWidth,
    x,
    y,
    centerX,
    centerY: centerYInBox,
    selectionCenterY: centerYInBox - curveOffsetY,
    width: style.boxEnabled ? boxWidth : style.textPath === "circle"
      ? curveRadius * 2 + fontSize
      : style.textPath ? Math.max(textWidth, curveRadius * 2 * Math.sin((curveAngle * Math.PI) / 360) + fontSize)
        : textWidth + pillPaddingX * 2,
    height: style.boxEnabled ? boxHeight : style.textPath ? curveHeight
      : visibleLines.length * lineHeight + pillPaddingY * 2,
    boxWidth,
    boxHeight,
    padding,
    boxEnabled: Boolean(style.boxEnabled),
    textAnchorX: style.boxEnabled
      ? align === "left" ? -boxWidth / 2 + padding
        : align === "right" ? boxWidth / 2 - padding : 0
      : 0,
    curveRadius,
    curveAngle,
    textPath: style.textPath ?? "straight",
    pillPaddingX,
    pillPaddingY,
  };
}

function colorWithOpacity(color, opacity = 1) {
  const match = /^#([0-9a-f]{6})$/i.exec(color ?? "");
  if (!match) return color ?? "#000000";
  const value = Number.parseInt(match[1], 16);
  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${Math.max(0, Math.min(1, opacity))})`;
}

function setCaptionFill(context, style, width, fontSize, lineY) {
  if (!style.gradient || typeof context.createLinearGradient !== "function") {
    context.fillStyle = style.color ?? "#ffffff";
    return;
  }
  const gradient = style.gradientType === "radial" &&
    typeof context.createRadialGradient === "function"
    ? context.createRadialGradient(0, lineY, 0, 0, lineY, width / 2)
    : context.createLinearGradient(-width / 2, lineY, width / 2, lineY);
  gradient.addColorStop(0, style.color ?? "#ffffff");
  gradient.addColorStop(1, style.gradientColor ?? "#ff765f");
  context.fillStyle = gradient;
}

function drawCurvedCaptionLine(context, text, layout, style, lineY) {
  const characters = Array.from(text);
  const widths = characters.map((character) => context.measureText(character).width);
  const totalWidth = widths.reduce((total, characterWidth) => total + characterWidth, 0);
  if (!totalWidth) return;
  const circle = layout.textPath === "circle";
  const radius = circle
    ? Math.max(layout.curveRadius, totalWidth / (Math.PI * 2))
    : Math.max(layout.curveRadius, totalWidth / ((layout.curveAngle * Math.PI) / 180));
  const span = circle ? Math.min(Math.PI * 2, totalWidth / radius) : totalWidth / radius;
  let angle = -Math.PI / 2 - span / 2;
  let distance = 0;
  characters.forEach((character, index) => {
    const advance = widths[index];
    const characterAngle = angle + (distance + advance / 2) / radius;
    context.save();
    context.translate(Math.cos(characterAngle) * radius, lineY + Math.sin(characterAngle) * radius);
    context.rotate(characterAngle + Math.PI / 2);
    if (style.glow) {
      context.shadowColor = colorWithOpacity(style.glowColor ?? "#ff765f", style.glowOpacity ?? 0.8);
      context.shadowBlur = Math.max(0, Math.min(60, style.glowBlur ?? 12));
      context.lineWidth = Math.max(context.lineWidth, context.shadowBlur / 2);
      context.strokeStyle = style.glowColor ?? "#ff765f";
      context.strokeText(character, 0, 0);
      context.strokeStyle = style.strokeColor ?? "#000";
      context.lineWidth = style.strokeWidth ?? context.lineWidth;
    }
    if (style.outline !== false) context.strokeText(character, 0, 0);
    context.fillText(character, 0, 0);
    context.restore();
    distance += advance;
  });
}

function drawRoundedRect(context, x, y, width, height, radius) {
  if (typeof context.roundRect === "function") {
    context.roundRect(x, y, width, height, radius);
    return;
  }
  context.moveTo(x + radius, y);
  context.lineTo(x + width - radius, y);
  context.quadraticCurveTo(x + width, y, x + width, y + radius);
  context.lineTo(x + width, y + height - radius);
  context.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  context.lineTo(x + radius, y + height);
  context.quadraticCurveTo(x, y + height, x, y + height - radius);
  context.lineTo(x, y + radius);
  context.quadraticCurveTo(x, y, x + radius, y);
}

export function drawCaption(context, text, position, width, height, fontSizePercent, style = {}) {
  const layout = getCaptionLayout(
    context,
    text,
    position,
    width,
    height,
    fontSizePercent,
    style,
  );
  if (!layout) return;
  const { fontSize, lineHeight, maxWidth, x, y, lines } = layout;
  context.save();
  context.translate(layout.boxEnabled ? layout.centerX : x, layout.boxEnabled ? layout.centerY : y ?? 0);
  if (style.rotation) context.rotate((style.rotation * Math.PI) / 180);
  if (style.skewX || style.skewY) {
    context.transform(1, style.skewY ?? 0, style.skewX ?? 0, 1, 0, 0);
  }
  context.font = `${style.fontWeight ?? 900} ${fontSize}px ${style.fontFamily ?? 'Impact, "Arial Black", sans-serif'}`;
  context.textAlign = style.align ?? "center";
  context.textBaseline = "middle";
  context.lineJoin = "round";
  context.lineWidth = style.strokeWidth ?? Math.max(2, fontSize * 0.12);
  context.strokeStyle = style.strokeColor ?? "#000";
  context.globalAlpha = Math.max(0, Math.min(1, style.opacity ?? 1));
  if (style.shadow) {
    context.shadowColor = colorWithOpacity(style.shadowColor ?? "#000000", style.shadowOpacity ?? 1);
    context.shadowBlur = Math.min(40, Math.max(0, style.shadowBlur ?? fontSize * 0.12));
    const shadowAngle = (style.shadowAngle ?? 56) * Math.PI / 180;
    const shadowDistance = style.shadowDistance ?? Math.hypot(style.shadowOffsetX ?? 2, style.shadowOffsetY ?? 3);
    context.shadowOffsetX = Math.cos(shadowAngle) * Math.min(40, Math.max(0, shadowDistance));
    context.shadowOffsetY = Math.sin(shadowAngle) * Math.min(40, Math.max(0, shadowDistance));
  }

  if (layout.boxEnabled) {
    context.fillStyle = colorWithOpacity(style.boxColor ?? "#000000", style.boxOpacity ?? 0.15);
    context.beginPath();
    drawRoundedRect(
      context,
      -layout.boxWidth / 2,
      -layout.boxHeight / 2,
      layout.boxWidth,
      layout.boxHeight,
      Math.min(layout.boxHeight / 2, fontSize * (style.boxRadius ?? 0.18)),
    );
    context.fill();
  }

  const firstY = layout.boxEnabled
    ? style.verticalAlign === "top"
      ? -layout.boxHeight / 2 + layout.padding + fontSize / 2
      : style.verticalAlign === "bottom"
        ? layout.boxHeight / 2 - layout.padding - lineHeight * (lines.length - 1) - fontSize / 2
        : -lineHeight * (lines.length - 1) / 2
    : y != null
    ? -lineHeight * (lines.length - 1) / 2
    : position === "top"
      ? fontSize * 0.72
      : height - fontSize * 0.72 - lineHeight * (lines.length - 1);

  lines.forEach((captionLine, index) => {
    const lineY = firstY + lineHeight * index;
    const textX = layout.textAnchorX;
    if (style.captionStyle === "black-pill" || style.captionStyle === "white-pill") {
      const lineWidth = context.measureText(captionLine).width;
      const pillX = style.align === "left"
        ? textX
        : style.align === "right" ? textX - lineWidth : textX - lineWidth / 2;
      const pillY = lineY - fontSize * 0.58 - layout.pillPaddingY;
      const pillWidth = lineWidth + layout.pillPaddingX * 2;
      const pillHeight = fontSize * 1.16 + layout.pillPaddingY * 2;
      const radius = Math.min(pillHeight / 2, fontSize * 0.34);
      context.fillStyle = style.captionStyle === "black-pill"
        ? "rgba(0, 0, 0, 0.72)"
        : "rgba(255, 255, 255, 0.82)";
      context.beginPath();
      drawRoundedRect(
        context,
        pillX - layout.pillPaddingX,
        pillY,
        pillWidth,
        pillHeight,
        radius,
      );
      context.fill();
    }
    const textY = lineY;
    setCaptionFill(
      context,
      style.captionStyle === "white-pill" && !style.gradient
        ? { ...style, color: style.color ?? "#111111" }
        : style,
      maxWidth,
      fontSize,
      textY,
    );
    if (style.glow) {
      const outlineColor = style.strokeColor ?? "#000";
      const outlineWidth = style.strokeWidth ?? context.lineWidth;
      context.shadowColor = colorWithOpacity(style.glowColor ?? "#ff765f", style.glowOpacity ?? 0.8);
      context.shadowBlur = Math.max(0, Math.min(60, style.glowBlur ?? 12));
      context.strokeStyle = style.glowColor ?? "#ff765f";
      context.lineWidth = Math.max(context.lineWidth, context.shadowBlur / 2);
      if (style.textPath === "straight") context.strokeText(captionLine, textX, textY, maxWidth);
      context.strokeStyle = outlineColor;
      context.lineWidth = outlineWidth;
    }
    if (style.textPath && style.textPath !== "straight") {
      drawCurvedCaptionLine(context, captionLine, layout, style, textY);
    } else {
      if (style.outline !== false) context.strokeText(captionLine, textX, textY, maxWidth);
      context.fillText(captionLine, textX, textY, maxWidth);
    }
  });
  context.restore();
}

export function getVideoOutputDimensions(sourceWidth, sourceHeight, requestedWidth, requestedHeight) {
  if (requestedWidth && requestedHeight) {
    return {
      width: Math.max(1, Math.min(1200, Math.round(requestedWidth))),
      height: Math.max(1, Math.min(1200, Math.round(requestedHeight))),
    };
  }
  const scale = Math.min(
    1,
    1200 / sourceWidth,
    1200 / sourceHeight,
    Math.sqrt(MAX_GIF_PIXELS / (sourceWidth * sourceHeight)),
  );
  return {
    width: Math.max(1, Math.floor(sourceWidth * scale)),
    height: Math.max(1, Math.floor(sourceHeight * scale)),
  };
}

function webmMimeType() {
  const recorder = globalThis.MediaRecorder;
  const candidates = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];
  if (typeof recorder?.isTypeSupported !== "function") return "video/webm";
  return candidates.find((mimeType) =>
    recorder.isTypeSupported(mimeType),
  ) ?? "";
}

function mp4MimeType() {
  const recorder = globalThis.MediaRecorder;
  const candidates = ["video/mp4;codecs=avc1.42E01E", "video/mp4"];
  if (typeof recorder?.isTypeSupported !== "function") return "";
  return candidates.find((mimeType) =>
    recorder.isTypeSupported(mimeType),
  ) ?? "";
}

export function supportsWebMExport() {
  return Boolean(
    typeof globalThis.MediaRecorder === "function" &&
    typeof globalThis.HTMLCanvasElement?.prototype?.captureStream === "function" &&
    webmMimeType(),
  );
}

export function supportsMP4Export() {
  return Boolean(
    typeof globalThis.MediaRecorder === "function" &&
    typeof globalThis.HTMLCanvasElement?.prototype?.captureStream === "function" &&
    mp4MimeType(),
  );
}

function layerAtTime(layer, timeMs) {
  const keyframes = Array.isArray(layer.keyframes)
    ? [...layer.keyframes].sort((left, right) => left.timeMs - right.timeMs)
    : [];
  if (timeMs === null || keyframes.length === 0) return layer;

  const before = [...keyframes].reverse().find((keyframe) => keyframe.timeMs <= timeMs);
  const after = keyframes.find((keyframe) => keyframe.timeMs >= timeMs);
  if (!before) return { ...layer, x: after.x, y: after.y, position: "custom" };
  if (!after || after.timeMs === before.timeMs) {
    return { ...layer, x: before.x, y: before.y, position: "custom" };
  }
  const progress = (timeMs - before.timeMs) / (after.timeMs - before.timeMs);
  return {
    ...layer,
    x: before.x + (after.x - before.x) * progress,
    y: before.y + (after.y - before.y) * progress,
    position: "custom",
  };
}

export function drawMemeOverlays(
  context,
  textLayers,
  strokes,
  width,
  height,
  fontSizePercent,
  timeMs = null,
  options = {},
) {
  textLayers.forEach((layer) => {
    if (timeMs !== null && (timeMs < (layer.startMs ?? 0) || timeMs > (layer.endMs ?? Infinity))) return;
    const positionedLayer = layerAtTime(layer, timeMs);
    context.save();
    context.globalCompositeOperation = [
      "source-over", "multiply", "screen", "overlay", "difference",
    ].includes(layer.blendMode) ? layer.blendMode : "source-over";
    if (layer.kind === "image") {
      const image = getOverlayImage(layer.imageDataUrl);
      if (image) {
        const ratio = image.naturalHeight / image.naturalWidth;
        const layerWidth = Math.min(
          width * Math.max(0.05, Math.min(0.8, layer.widthPercent ?? 0.25)),
          (height * 0.8) / ratio,
        );
        const layerHeight = layerWidth * ratio;
        context.globalAlpha = Math.max(0, Math.min(1, positionedLayer.opacity ?? 1));
        context.translate((positionedLayer.x ?? 0.5) * width, (positionedLayer.y ?? 0.5) * height);
        if (positionedLayer.rotation) context.rotate((positionedLayer.rotation * Math.PI) / 180);
        if (positionedLayer.skewX || positionedLayer.skewY) {
          context.transform(1, positionedLayer.skewY ?? 0, positionedLayer.skewX ?? 0, 1, 0, 0);
        }
        context.drawImage(image, -layerWidth / 2, -layerHeight / 2, layerWidth, layerHeight);
      }
    } else {
      drawCaption(
        context,
        layer.text,
        positionedLayer.position ?? "custom",
        width,
        height,
        fontSizePercent,
        positionedLayer,
      );
    }
    context.restore();
  });

  strokes.forEach((stroke) => {
    context.save();
    context.strokeStyle = stroke.color;
    context.lineWidth = Math.max(1, width * stroke.widthPercent);
    context.lineCap = "round";
    context.lineJoin = "round";
    context.beginPath();
    context.moveTo(stroke.points[0].x * width, stroke.points[0].y * height);
    if (stroke.points.length === 1) {
      context.lineTo(stroke.points[0].x * width + 0.01, stroke.points[0].y * height);
    }
    stroke.points.slice(1).forEach(({ x, y }) => {
      context.lineTo(x * width, y * height);
    });
    context.stroke();
    context.restore();
  });

  const { vertical: verticalGuide, horizontal: horizontalGuide } = options.snapGuides ?? {};
  if (verticalGuide != null || horizontalGuide != null) {
    context.save();
    context.strokeStyle = "#52d7ff";
    context.lineWidth = Math.max(1, width * 0.002);
    context.setLineDash([Math.max(4, width * 0.01), Math.max(3, width * 0.008)]);
    context.beginPath();
    if (verticalGuide != null) {
      context.moveTo(verticalGuide * width, 0);
      context.lineTo(verticalGuide * width, height);
    }
    if (horizontalGuide != null) {
      context.moveTo(0, horizontalGuide * height);
      context.lineTo(width, horizontalGuide * height);
    }
    context.stroke();
    context.restore();
  }

  const selectedLayer = textLayers.find((layer) => layer.id === options.selectedLayerId);
  if (selectedLayer) {
    drawLayerSelection(context, selectedLayer, width, height, fontSizePercent);
  }
}

export function getMemeLayerBounds(context, layer, width, height, fontSizePercent) {
  const centerX = (layer.x ?? 0.5) * width;
  const centerY = (layer.y ?? (layer.position === "top" ? 0.08 : 0.92)) * height;
  if (layer.kind === "image") {
    const image = getOverlayImage(layer.imageDataUrl);
    const ratio = image?.naturalWidth && image?.naturalHeight
      ? image.naturalHeight / image.naturalWidth
      : 1;
    const layerWidth = Math.min(
      width * Math.max(0.05, Math.min(0.8, layer.widthPercent ?? 0.25)),
      (height * 0.8) / ratio,
    );
    return {
      centerX,
      centerY,
      width: layerWidth,
      height: layerWidth * ratio,
      rotation: layer.rotation ?? 0,
    };
  }

  const layout = getCaptionLayout(
    context,
    layer.text,
    layer.position ?? "custom",
    width,
    height,
    fontSizePercent,
    layer,
  );
  return layout
    ? {
        centerX: layout.centerX,
        centerY: layout.selectionCenterY,
        width: layout.width,
        height: layout.height,
        rotation: layer.rotation ?? 0,
      }
    : null;
}

function layerLocalPoint(point, bounds) {
  const radians = (bounds.rotation * Math.PI) / 180;
  const dx = point.x - bounds.centerX;
  const dy = point.y - bounds.centerY;
  return {
    x: dx * Math.cos(radians) + dy * Math.sin(radians),
    y: -dx * Math.sin(radians) + dy * Math.cos(radians),
  };
}

export function getMemeLayerPointerTarget(point, bounds) {
  if (!bounds) return null;
  const local = layerLocalPoint(point, bounds);
  const rotationHandle = { x: 0, y: -bounds.height / 2 - 24 };
  const resizeHandle = { x: bounds.width / 2, y: bounds.height / 2 };
  if (Math.hypot(local.x - rotationHandle.x, local.y - rotationHandle.y) <= 16) {
    return "rotate";
  }
  if (Math.hypot(local.x - resizeHandle.x, local.y - resizeHandle.y) <= 16) {
    return "resize";
  }
  return Math.abs(local.x) <= bounds.width / 2 &&
    Math.abs(local.y) <= bounds.height / 2
    ? "move"
    : null;
}

function drawLayerSelection(context, layer, width, height, fontSizePercent) {
  const bounds = getMemeLayerBounds(context, layer, width, height, fontSizePercent);
  if (!bounds) return;
  context.save();
  context.translate(bounds.centerX, bounds.centerY);
  context.rotate((bounds.rotation * Math.PI) / 180);
  context.strokeStyle = "#ff765f";
  context.lineWidth = Math.max(1, width * 0.003);
  context.setLineDash([Math.max(3, width * 0.008), Math.max(2, width * 0.005)]);
  context.strokeRect(-bounds.width / 2, -bounds.height / 2, bounds.width, bounds.height);
  context.setLineDash([]);
  const handleRadius = Math.max(5, width * 0.012);
  const rotationY = -bounds.height / 2 - 24;
  context.beginPath();
  context.moveTo(0, -bounds.height / 2);
  context.lineTo(0, rotationY);
  context.stroke();
  for (const handle of [
    { x: 0, y: rotationY },
    { x: bounds.width / 2, y: bounds.height / 2 },
  ]) {
    context.beginPath();
    context.arc(handle.x, handle.y, handleRadius, 0, Math.PI * 2);
    context.fillStyle = "#ffffff";
    context.fill();
    context.strokeStyle = "#ff765f";
    context.stroke();
  }
  context.restore();
}

export function applyPixelEffectsToData(data, width, height, effects = {}) {
  const source = new Uint8ClampedArray(data);
  const result = new Uint8ClampedArray(data);
  if (effects.chromaticAberration) {
    const shift = Math.max(1, Math.min(12, Math.round(width * 0.008)));
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const pixel = (y * width + x) * 4;
        const redPixel = (y * width + Math.max(0, x - shift)) * 4;
        const bluePixel = (y * width + Math.min(width - 1, x + shift)) * 4;
        result[pixel] = source[redPixel];
        result[pixel + 2] = source[bluePixel + 2];
      }
    }
  }
  if (effects.noise) {
    let seed = 0x12345678;
    const noiseSource = effects.chromaticAberration ? result : source;
    for (let pixel = 0; pixel < width * height; pixel += 1) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const grain = ((seed >>> 24) / 255 - 0.5) * 42;
      const offset = pixel * 4;
      result[offset] = noiseSource[offset] + grain;
      result[offset + 1] = noiseSource[offset + 1] + grain;
      result[offset + 2] = noiseSource[offset + 2] + grain;
    }
  }
  return result;
}

function applyPixelEffects(context, effects = {}) {
  const canvas = context.canvas;
  const width = canvas.width;
  const height = canvas.height;
  if (effects.pixelate) {
    const divisor = 14;
    const smallCanvas = globalThis.document.createElement("canvas");
    smallCanvas.width = Math.max(1, Math.round(width / divisor));
    smallCanvas.height = Math.max(1, Math.round(height / divisor));
    const smallContext = smallCanvas.getContext("2d");
    if (!smallContext) throw new Error("The pixelation effect could not create a working canvas.");
    smallContext.drawImage(canvas, 0, 0, width, height, 0, 0, smallCanvas.width, smallCanvas.height);
    context.save();
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, width, height);
    context.imageSmoothingEnabled = false;
    context.drawImage(smallCanvas, 0, 0, smallCanvas.width, smallCanvas.height, 0, 0, width, height);
    context.restore();
    smallCanvas.width = 0;
    smallCanvas.height = 0;
  }
  if (effects.chromaticAberration || effects.noise) {
    const frame = context.getImageData(0, 0, width, height);
    frame.data.set(applyPixelEffectsToData(frame.data, width, height, effects));
    context.putImageData(frame, 0, 0);
  }
}

export function drawTransformedSource(context, source, width, height, transform = {}, effects = {}) {
  const zoom = Math.max(1, Math.min(2, Number(transform.zoom) || 1));
  const brightness = Math.max(50, Math.min(150, Number(transform.brightness) || 100));
  const contrast = Math.max(50, Math.min(300,
    (Number(transform.contrast) || 100) * (effects.contrastBoost ? 2 : 1),
  ));
  const sourceWidth = source.videoWidth || source.naturalWidth || source.width;
  const sourceHeight = source.videoHeight || source.naturalHeight || source.height;
  const scale = Math.max(width / sourceWidth, height / sourceHeight) * zoom;
  context.save();
  context.filter = `brightness(${brightness}%) contrast(${contrast}%)`;
  context.translate(width / 2, height / 2);
  context.scale(transform.flipX ? -1 : 1, 1);
  context.drawImage(
    source,
    (-sourceWidth * scale) / 2,
    (-sourceHeight * scale) / 2,
    sourceWidth * scale,
    sourceHeight * scale,
  );
  context.restore();
  applyPixelEffects(context, effects);
}

function ditherPixels(frameData, width, height) {
  const dithered = new Uint8ClampedArray(frameData);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const offset = (BAYER_4X4[y % 4][x % 4] - 7.5) * 2;
      const pixelOffset = (y * width + x) * 4;
      dithered[pixelOffset] += offset;
      dithered[pixelOffset + 1] += offset;
      dithered[pixelOffset + 2] += offset;
    }
  }
  return dithered;
}

function createCanvas(width, height) {
  const canvas = globalThis.document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("This browser cannot render GIF frames for editing.");
  return { canvas, context };
}

async function loadSourceBlob(source) {
  if (source instanceof Blob) return source;
  const response = await fetch(source);
  if (!response.ok) throw new Error(`Image request returned HTTP ${response.status}.`);
  return response.blob();
}

function isGif(bytes) {
  const signature = new TextDecoder().decode(bytes.slice(0, 6));
  return signature === "GIF87a" || signature === "GIF89a";
}

export async function inspectMedia(source) {
  const sourceBlob = await loadSourceBlob(source);
  if (sourceBlob.type.startsWith("video/")) {
    const url = URL.createObjectURL(sourceBlob);
    try {
      const video = await loadVideo(url);
      return {
        isGif: false,
        isVideo: true,
        durationMs: Math.round(video.duration * 1000),
        frameCount: Math.ceil(video.duration * 1000 / VIDEO_FRAME_INTERVAL_MS),
        width: video.videoWidth,
        height: video.videoHeight,
      };
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  if (!isGif(await sourceBlob.slice(0, 6).arrayBuffer())) {
    const url = URL.createObjectURL(sourceBlob);
    try {
      const image = new globalThis.Image();
      image.src = url;
      if (typeof image.decode === "function") {
        await image.decode();
      } else {
        await new Promise((resolve, reject) => {
          image.onload = resolve;
          image.onerror = () => reject(new Error("The image could not be decoded."));
        });
      }
      return {
        isGif: false,
        isVideo: false,
        durationMs: 0,
        frameCount: 1,
        width: image.naturalWidth,
        height: image.naturalHeight,
      };
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  let parsedGif;
  try {
    parsedGif = parseGIF(await sourceBlob.arrayBuffer());
  } catch (cause) {
    throw new Error("The GIF file could not be decoded.", { cause });
  }
  const frames = parsedGif.frames.filter((frame) => frame.image);
  return {
    isGif: true,
    isVideo: false,
    durationMs: frames.reduce(
      (duration, frame) => duration + Math.max(20, Number(frame.gce?.delay || 10) * 10),
      0,
    ),
    frameCount: frames.length,
    width: parsedGif.lsd.width,
    height: parsedGif.lsd.height,
  };
}

function loadVideo(url) {
  const video = globalThis.document.createElement("video");
  video.preload = "auto";
  video.muted = true;
  video.playsInline = true;
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      video.removeEventListener("loadedmetadata", onLoaded);
      video.removeEventListener("error", onError);
    };
    const onLoaded = () => {
      cleanup();
      if (!Number.isFinite(video.duration) || !video.videoWidth || !video.videoHeight) {
        reject(new Error("This video has invalid dimensions or duration."));
        return;
      }
      resolve(video);
    };
    const onError = () => {
      cleanup();
      reject(new Error("This browser could not decode the selected video."));
    };
    video.addEventListener("loadedmetadata", onLoaded, { once: true });
    video.addEventListener("error", onError, { once: true });
    video.src = url;
    video.load();
  });
}

function seekVideo(video, timeSeconds) {
  if (Math.abs(video.currentTime - timeSeconds) < 0.001) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      video.removeEventListener("seeked", onSeeked);
      video.removeEventListener("error", onError);
    };
    const onSeeked = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error("The browser could not seek to a video frame."));
    };
    video.addEventListener("seeked", onSeeked, { once: true });
    video.addEventListener("error", onError, { once: true });
    video.currentTime = timeSeconds;
  });
}

function waitForVideoFrame(video) {
  if (video.readyState >= 2) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      video.removeEventListener("loadeddata", onLoaded);
      video.removeEventListener("error", onError);
    };
    const onLoaded = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error("The video frame could not be decoded."));
    };
    video.addEventListener("loadeddata", onLoaded, { once: true });
    video.addEventListener("error", onError, { once: true });
    if (video.readyState >= 2) onLoaded();
  });
}

async function encodeVideo(sourceBlob, captions) {
  await preloadMemeImageLayers(captions.textLayers ?? []);
  if (sourceBlob.size > MAX_GIF_BYTES) {
    throw new Error("This video is too large to edit in the browser.");
  }
  const url = URL.createObjectURL(sourceBlob);
  let video;
  try {
    video = await loadVideo(url);
    const width = video.videoWidth;
    const height = video.videoHeight;
    const { width: outputWidth, height: outputHeight } = getVideoOutputDimensions(
      width,
      height,
      captions.outputWidth,
      captions.outputHeight,
    );
    if (outputWidth * outputHeight > MAX_GIF_PIXELS) {
      throw new Error("This video frame is too large to edit in the browser.");
    }

    async function encodeVideoWithRecorder(video, captions, format) {
      const supported = format === "mp4" ? supportsMP4Export() : supportsWebMExport();
      const mimeType = format === "mp4" ? mp4MimeType() : webmMimeType();
      const formatLabel = format.toUpperCase();
      if (!supported) {
        throw new Error(`${formatLabel} export requires browser support for canvas capture and MediaRecorder.`);
      }
      if (captions.reverse) {
        throw new Error(`${formatLabel} export does not support reverse playback. Turn off Reverse playback or export as GIF.`);
      }

      let stream;
      let animationFrameId = 0;
      let recorder;
      let recordingResult;
      try {
        const { width: outputWidth, height: outputHeight } = getVideoOutputDimensions(
          video.videoWidth,
          video.videoHeight,
          captions.outputWidth,
          captions.outputHeight,
        );
        const durationMs = Math.round(video.duration * 1000);
        const trimStartMs = Math.max(0, Number(captions.trimStartMs) || 0);
        const trimEndMs = Math.min(durationMs, Number(captions.trimEndMs) || durationMs);
        const clipDurationMs = trimEndMs - trimStartMs;
        if (clipDurationMs <= 0) {
          throw new Error("Choose a video timeline range that includes a frame.");
        }
        if (clipDurationMs > MAX_VIDEO_CLIP_MS) {
          throw new Error(`${formatLabel} export is limited to 10 seconds. Trim the clip and try again.`);
        }

        const { canvas, context } = createCanvas(outputWidth, outputHeight);
        if (typeof canvas.captureStream !== "function") {
          throw new Error("This browser cannot capture the edited canvas as video.");
        }
        await waitForVideoFrame(video);
        await seekVideo(video, trimStartMs / 1000);
        drawTransformedSource(context, video, outputWidth, outputHeight, captions.transform, captions.effects);
        drawMemeOverlays(
          context,
          captions.textLayers ?? [
            { text: captions.topText, position: "top" },
            { text: captions.bottomText, position: "bottom" },
          ],
          captions.strokes ?? [],
          outputWidth,
          outputHeight,
          captions.fontSizePercent,
          0,
        );
        stream = canvas.captureStream(15);
        recorder = new globalThis.MediaRecorder(stream, {
          mimeType,
          videoBitsPerSecond: 4_000_000,
        });
        recordingResult = new Promise((resolve, reject) => {
          const chunks = [];
          recorder.addEventListener("dataavailable", (event) => {
            if (event.data.size) chunks.push(event.data);
          });
          recorder.addEventListener("error", (event) => {
            reject(event.error ?? new Error(`The browser could not encode this ${formatLabel}.`));
          }, { once: true });
          recorder.addEventListener("stop", () => {
            resolve(new Blob(chunks, {
              type: format === "mp4" ? "video/mp4" : "video/webm",
            }));
          }, { once: true });
        });
        recordingResult.catch(() => {});
        recorder.start(250);

        video.playbackRate = Math.max(0.25, Math.min(4, Number(captions.speed) || 1));
        const playbackStartedAt = globalThis.performance.now();
        await video.play();
        await new Promise((resolve, reject) => {
          const drawFrame = () => {
            const timeMs = Math.max(0, video.currentTime * 1000 - trimStartMs);
            drawTransformedSource(context, video, outputWidth, outputHeight, captions.transform, captions.effects);
            drawMemeOverlays(
              context,
              captions.textLayers ?? [
                { text: captions.topText, position: "top" },
                { text: captions.bottomText, position: "bottom" },
              ],
              captions.strokes ?? [],
              outputWidth,
              outputHeight,
              captions.fontSizePercent,
              timeMs,
            );
            if (video.currentTime * 1000 >= trimEndMs) {
              video.pause();
              resolve();
              return;
            }
            if (globalThis.performance.now() - playbackStartedAt > clipDurationMs / video.playbackRate + 5000) {
              video.pause();
              reject(new Error(`${formatLabel} capture timed out before the selected clip finished.`));
              return;
            }
            animationFrameId = globalThis.requestAnimationFrame(drawFrame);
          };
          animationFrameId = globalThis.requestAnimationFrame(drawFrame);
        });

        recorder.stop();
        const blob = await recordingResult;
        if (!blob.size) throw new Error(`The browser produced an empty ${formatLabel} file.`);
        return blob;
      } catch (cause) {
        if (video && !video.paused) video.pause();
        if (recorder?.state === "recording") {
          recorder.stop();
          await recordingResult?.catch(() => {});
        }
        throw cause;
      } finally {
        if (animationFrameId) globalThis.cancelAnimationFrame(animationFrameId);
        stream?.getTracks().forEach((track) => track.stop());
      }
    }

    if (captions.outputFormat === "webm" || captions.outputFormat === "mp4") {
      return await encodeVideoWithRecorder(video, captions, captions.outputFormat);
    }

    const durationMs = Math.round(video.duration * 1000);
    const trimStartMs = Math.max(0, Number(captions.trimStartMs) || 0);
    const trimEndMs = Math.min(durationMs, Number(captions.trimEndMs) || durationMs);
    const clipDurationMs = trimEndMs - trimStartMs;
    if (clipDurationMs <= 0) {
      throw new Error("Choose a video timeline range that includes at least one frame.");
    }
    if (clipDurationMs > MAX_VIDEO_CLIP_MS) {
      throw new Error("Video-to-GIF export is limited to 10 seconds. Trim the clip and try again.");
    }

    const frameCount = Math.max(1, Math.min(
      MAX_GIF_FRAMES,
      Math.ceil(clipDurationMs / VIDEO_FRAME_INTERVAL_MS),
      Math.floor(MAX_TOTAL_FRAME_PIXELS / (outputWidth * outputHeight)),
    ));
    const frameIntervalMs = clipDurationMs / frameCount;
    if (captions.reverse && outputWidth * outputHeight * frameCount > 6_000_000) {
      throw new Error("Reverse playback is limited to smaller video clips to protect browser memory.");
    }

    const { context } = createCanvas(outputWidth, outputHeight);
    const encoder = GIFEncoder();
    const reverseFrames = [];
    const speed = Math.max(0.25, Math.min(4, Number(captions.speed) || 1));
    const colorCount = Math.max(2, Math.min(256, captions.colorCount ?? 256));
    let encodedCount = 0;
    await waitForVideoFrame(video);

    for (let index = 0; index < frameCount; index += 1) {
      const frameTimeMs = Math.min(Math.round(index * frameIntervalMs), clipDurationMs - 1);
      await seekVideo(video, (trimStartMs + frameTimeMs) / 1000);
      drawTransformedSource(
        context,
        video,
        outputWidth,
        outputHeight,
        captions.transform,
        captions.effects,
      );
      drawMemeOverlays(
        context,
        captions.textLayers ?? [
          { text: captions.topText, position: "top" },
          { text: captions.bottomText, position: "bottom" },
        ],
        captions.strokes ?? [],
        outputWidth,
        outputHeight,
        captions.fontSizePercent,
        frameTimeMs,
      );

      const frameData = context.getImageData(0, 0, outputWidth, outputHeight).data;
      const remainingMs = clipDurationMs - frameTimeMs;
      const delay = Math.max(
        20,
        Math.round(Math.min(frameIntervalMs, remainingMs) / speed),
      );
      if (captions.reverse) {
        reverseFrames.push({ data: new Uint8ClampedArray(frameData), delay });
      } else {
        const palette = quantize(frameData, colorCount);
        encoder.writeFrame(
          applyPalette(captions.dither ? ditherPixels(frameData, outputWidth, outputHeight) : frameData, palette),
          outputWidth,
          outputHeight,
          { palette, delay, dispose: 1, ...(encodedCount === 0 ? { repeat: 0 } : {}) },
        );
      }
      encodedCount += 1;
      if (index > 0 && index % 4 === 0) {
        await new Promise((resolve) => globalThis.setTimeout(resolve, 0));
      }
    }

    if (captions.reverse) {
      reverseFrames.reverse().forEach(({ data, delay }, index) => {
        const palette = quantize(data, colorCount);
        encoder.writeFrame(
          applyPalette(captions.dither ? ditherPixels(data, outputWidth, outputHeight) : data, palette),
          outputWidth,
          outputHeight,
          { palette, delay, dispose: 1, ...(index === 0 ? { repeat: 0 } : {}) },
        );
      });
    }
    if (!encodedCount) throw new Error("The selected video clip did not contain any decodable frames.");
    encoder.finish();
    return new Blob([encoder.bytes()], { type: "image/gif" });
  } finally {
    video?.pause();
    video?.removeAttribute("src");
    video?.load();
    URL.revokeObjectURL(url);
  }
}

async function encodeGif(sourceBlob, captions) {
  await preloadMemeImageLayers(captions.textLayers ?? []);
  if (sourceBlob.size > MAX_GIF_BYTES) {
    throw new Error("This GIF is too large to edit in the browser.");
  }

  const bytes = await sourceBlob.arrayBuffer();
  let parsedGif;
  try {
    parsedGif = parseGIF(bytes);
  } catch (cause) {
    throw new Error("The GIF file could not be decoded.", { cause });
  }

  const { width, height } = parsedGif.lsd;
  const outputWidth = Math.max(1, Math.min(1200, Math.round(captions.outputWidth || width)));
  const outputHeight = Math.max(1, Math.min(1200, Math.round(captions.outputHeight || height)));
  const frameCount = parsedGif.frames.filter((frame) => frame.image).length;
  const totalFramePixels = width * height * frameCount;
  if (
    !width ||
    !height ||
    width * height > MAX_GIF_PIXELS ||
    frameCount === 0 ||
    frameCount > MAX_GIF_FRAMES ||
    totalFramePixels > MAX_TOTAL_FRAME_PIXELS
  ) {
    throw new Error("This GIF is too large or has too many frames to edit in the browser.");
  }

  const frames = decompressFrames(parsedGif, true);
  const base = createCanvas(width, height);
  const output = createCanvas(outputWidth, outputHeight);
  const patch = createCanvas(1, 1);
  const encoder = GIFEncoder();
  const totalDurationMs = frames.reduce((duration, frame) =>
    duration + Math.max(20, frame.delay ?? 100), 0);
  const trimStartMs = Math.max(0, Number(captions.trimStartMs) || 0);
  const trimEndMs = Math.min(
    totalDurationMs,
    Number(captions.trimEndMs) || totalDurationMs,
  );
  if (trimEndMs <= trimStartMs) {
    throw new Error("Choose a timeline range that includes at least one frame.");
  }
  const speed = Math.max(0.25, Math.min(4, Number(captions.speed) || 1));
  const reverse = Boolean(captions.reverse);
  if (reverse && outputWidth * outputHeight * frameCount > 6_000_000) {
    throw new Error("Reverse playback is limited to smaller GIFs to protect browser memory.");
  }
  const reversedFrames = [];
  base.context.fillStyle = "#fff";
  base.context.fillRect(0, 0, width, height);

  let previousFrame = null;
  let restoreFrame = null;
  let elapsedMs = 0;
  let encodedCount = 0;
  for (let index = 0; index < frames.length; index += 1) {
    const frame = frames[index];
    if (previousFrame?.disposalType === 2) {
      base.context.fillStyle = "#fff";
      base.context.fillRect(
        previousFrame.dims.left,
        previousFrame.dims.top,
        previousFrame.dims.width,
        previousFrame.dims.height,
      );
    } else if (previousFrame?.disposalType === 3 && restoreFrame) {
      base.context.putImageData(restoreFrame, 0, 0);
    }

    const restoreBeforeDraw = frame.disposalType === 3
      ? base.context.getImageData(0, 0, width, height)
      : null;
    patch.canvas.width = frame.dims.width;
    patch.canvas.height = frame.dims.height;
    const patchImage = patch.context.createImageData(frame.dims.width, frame.dims.height);
    patchImage.data.set(frame.patch);
    patch.context.putImageData(patchImage, 0, 0);
    base.context.drawImage(patch.canvas, frame.dims.left, frame.dims.top);

    const frameDelay = Math.max(20, frame.delay ?? 100);
    const frameStartMs = elapsedMs;
    const frameEndMs = elapsedMs + frameDelay;
    elapsedMs = frameEndMs;
    const clippedDelay = Math.max(
      0,
      Math.min(frameEndMs, trimEndMs) - Math.max(frameStartMs, trimStartMs),
    );
    if (!clippedDelay) {
      previousFrame = frame;
      restoreFrame = restoreBeforeDraw;
      continue;
    }

    drawTransformedSource(
      output.context,
      base.canvas,
      outputWidth,
      outputHeight,
      captions.transform,
      captions.effects,
    );
    drawMemeOverlays(
      output.context,
      captions.textLayers ?? [
        { text: captions.topText, position: "top" },
        { text: captions.bottomText, position: "bottom" },
      ],
      captions.strokes ?? [],
      outputWidth,
      outputHeight,
      captions.fontSizePercent,
      Math.max(0, frameStartMs - trimStartMs),
    );

    const frameData = output.context.getImageData(0, 0, outputWidth, outputHeight).data;
    const delay = Math.max(20, Math.round(clippedDelay / speed));
    if (reverse) {
      reversedFrames.push({ frameData: new Uint8ClampedArray(frameData), delay });
    } else {
      const palette = quantize(frameData, Math.max(2, Math.min(256, captions.colorCount ?? 256)));
      const indexedFrame = applyPalette(
        captions.dither ? ditherPixels(frameData, outputWidth, outputHeight) : frameData,
        palette,
      );
      encoder.writeFrame(indexedFrame, outputWidth, outputHeight, {
        palette,
        delay,
        dispose: 1,
        ...(encodedCount === 0 ? { repeat: 0 } : {}),
      });
    }
    encodedCount += 1;

    previousFrame = frame;
    restoreFrame = restoreBeforeDraw;
    if (index > 0 && index % 4 === 0) {
      await new Promise((resolve) => globalThis.setTimeout(resolve, 0));
    }
  }

  if (reverse) {
    reversedFrames.reverse().forEach(({ frameData, delay }, index) => {
      const palette = quantize(frameData, Math.max(2, Math.min(256, captions.colorCount ?? 256)));
      const indexedFrame = applyPalette(
        captions.dither ? ditherPixels(frameData, outputWidth, outputHeight) : frameData,
        palette,
      );
      encoder.writeFrame(indexedFrame, outputWidth, outputHeight, {
        palette,
        delay,
        dispose: 1,
        ...(index === 0 ? { repeat: 0 } : {}),
      });
    });
  }
  if (!encodedCount) throw new Error("The selected timeline range does not include any GIF frames.");
  encoder.finish();
  return new Blob([encoder.bytes()], { type: "image/gif" });
}

async function encodeImage(sourceBlob, captions) {
  await preloadMemeImageLayers(captions.textLayers ?? []);
  if (sourceBlob.size > MAX_GIF_BYTES) {
    throw new Error("This image is too large to edit in the browser.");
  }

  const imageUrl = URL.createObjectURL(sourceBlob);
  try {
    const image = new globalThis.Image();
    image.src = imageUrl;
    if (typeof image.decode === "function") {
      await image.decode();
    } else {
      await new Promise((resolve, reject) => {
        image.onload = resolve;
        image.onerror = () => reject(new Error("The image could not be decoded."));
      });
    }

    const { naturalWidth: sourceWidth, naturalHeight: sourceHeight } = image;
    const width = Math.max(1, Math.min(1200, Math.round(captions.outputWidth || sourceWidth)));
    const height = Math.max(1, Math.min(1200, Math.round(captions.outputHeight || sourceHeight)));
    if (
      !sourceWidth ||
      !sourceHeight ||
      sourceWidth * sourceHeight > MAX_GIF_PIXELS ||
      width * height > MAX_GIF_PIXELS
    ) {
      throw new Error("This image is too large to edit in the browser.");
    }

    const { canvas, context } = createCanvas(width, height);
    drawTransformedSource(context, image, width, height, captions.transform, captions.effects);
    drawMemeOverlays(
      context,
      captions.textLayers ?? [
        { text: captions.topText, position: "top" },
        { text: captions.bottomText, position: "bottom" },
      ],
      captions.strokes ?? [],
      width,
      height,
      captions.fontSizePercent,
    );
    return await new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob?.type === (captions.outputFormat ?? "image/png")) resolve(blob);
        else reject(new Error(`This browser could not export the image as ${captions.outputFormat ?? "PNG"}.`));
      }, captions.outputFormat ?? "image/png", captions.imageOutputQuality ?? 0.9);
    });
  } finally {
    URL.revokeObjectURL(imageUrl);
  }
}

export async function createCaptionedGif(source, captions) {
  const sourceBlob = await loadSourceBlob(source);
  if (!isGif(await sourceBlob.slice(0, 6).arrayBuffer())) {
    throw new Error("This result is not an animated GIF that the editor can decode.");
  }
  return encodeGif(sourceBlob, captions);
}

export async function createCaptionedMedia(source, captions) {
  const sourceBlob = await loadSourceBlob(source);
  if (sourceBlob.type.startsWith("video/")) {
    return encodeVideo(sourceBlob, captions);
  }
  const isAnimatedGif = isGif(await sourceBlob.slice(0, 6).arrayBuffer());
  return isAnimatedGif && !["image/png", "image/jpeg", "image/webp"].includes(captions.outputFormat)
    ? encodeGif(sourceBlob, captions)
    : encodeImage(sourceBlob, captions);
}
