import { MEME_FONT_FAMILIES } from "../constants/memeFonts.js";
import LZString from "lz-string";

const MAX_SHARE_LENGTH = 12_000;
const MAX_ENCRYPTED_SHARE_LENGTH = 32_000;
const MAX_SHARE_PAYLOAD_LENGTH = 256_000;
const SHARE_KEY_DERIVATION_ITERATIONS = 310_000;
const MAX_TEXT_LAYERS = 40;
const MAX_IMAGE_LAYER_LENGTH = 4 * 1024 * 1024 + 128;
const MAX_IMAGE_LAYER_DATA = 8 * 1024 * 1024 + 1024;
const MAX_STROKES = 100;
const MAX_STROKE_POINTS = 20_000;
const OUTPUT_PRESETS = new Set([
  "original", "square", "landscape", "portrait", "story",
  "communitySquare", "xLandscape", "socialStory",
]);

function boundedNumber(value, fallback, min, max) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback;
}

function encodeBase64Url(value) {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function decodeBase64Url(value) {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "="));
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function encodeBytesBase64Url(bytes) {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function decodeBase64UrlBytes(value) {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "="));
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function createSharePayload({ sourceUrl, title, provider, settings }) {
  let source;
  try {
    source = new URL(sourceUrl);
  } catch {
    throw new Error("A public HTTPS image URL is required to create a share link.");
  }
  if (source.protocol !== "https:" || source.username || source.password) {
    throw new Error("Only public HTTPS media can be shared in a link. Use a project file for local uploads.");
  }
  return {
    version: 1,
    sourceUrl: source.href,
    title: typeof title === "string" ? title.slice(0, 100) : "Shared meme",
    provider: typeof provider === "string" ? provider.slice(0, 40) : "shared-link",
    settings: normalizeMemeSettings(settings),
  };
}

function createSharedItem(payload) {
  if (payload?.version !== 1 || typeof payload.sourceUrl !== "string") {
    throw new Error("This share link is not a supported meme edit.");
  }
  const source = new URL(payload.sourceUrl);
  if (source.protocol !== "https:" || source.username || source.password) {
    throw new Error("The share link must use a public HTTPS media URL.");
  }
  return {
    item: {
      id: `shared-${source.href}`,
      title: typeof payload.title === "string" ? payload.title.slice(0, 100) : "Shared meme",
      imageUrl: source.href,
      provider: typeof payload.provider === "string" ? payload.provider.slice(0, 40) : "shared-link",
      kind: "gif",
    },
    settings: normalizeMemeSettings(payload.settings),
    error: "",
  };
}

function createShareUrl(token, parameter, currentUrl, maxLength = MAX_SHARE_LENGTH) {
  const shareUrl = new URL(currentUrl);
  shareUrl.hash = `#/editor?${parameter}=${token}`;
  if (shareUrl.href.length > maxLength) {
    throw new Error("This edit is too detailed for a share link. Export a portable project instead.");
  }
  return shareUrl.href;
}

async function deriveShareKey(password, salt, usages) {
  if (!globalThis.crypto?.subtle) {
    throw new Error("Web Crypto is unavailable in this browser.");
  }
  const material = await globalThis.crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password.normalize("NFKC")),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return globalThis.crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt,
      iterations: SHARE_KEY_DERIVATION_ITERATIONS,
      hash: "SHA-256",
    },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    usages,
  );
}

function normalizeTextLayer(layer) {
  if (!layer || typeof layer.id !== "string" || typeof layer.text !== "string") {
    throw new Error("The shared meme contains an invalid text layer.");
  }
  const kind = layer.kind === "sticker" ? "sticker" : layer.kind === "image" ? "image" : "text";
  let imageDataUrl;
  if (kind === "image") {
    imageDataUrl = layer.imageDataUrl;
    if (
      typeof imageDataUrl !== "string" ||
      imageDataUrl.length > MAX_IMAGE_LAYER_LENGTH ||
      !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=\r\n]+$/.test(imageDataUrl)
    ) {
      throw new Error("The shared meme contains an invalid or oversized image sticker.");
    }
  }
  const keyframes = Array.isArray(layer.keyframes)
    ? layer.keyframes.slice(0, 60).map((keyframe) => ({
        timeMs: boundedNumber(keyframe?.timeMs, 0, 0, 3_600_000),
        x: boundedNumber(keyframe?.x, 0.5, 0, 1),
        y: boundedNumber(keyframe?.y, 0.5, 0, 1),
      }))
    : [];
  return {
    id: layer.id.slice(0, 100),
    label: typeof layer.label === "string" ? layer.label.slice(0, 100) : "Text",
    text: layer.text.slice(0, 100),
    kind,
    position: ["top", "bottom", "custom"].includes(layer.position) ? layer.position : "custom",
    x: boundedNumber(layer.x, 0.5, 0, 1),
    y: boundedNumber(layer.y, layer.position === "top" ? 0.08 : 0.92, 0, 1),
    widthPercent: boundedNumber(layer.widthPercent, 0.25, 0.05, 0.8),
    ...(imageDataUrl ? { imageDataUrl } : {}),
    fontFamily: MEME_FONT_FAMILIES.has(layer.fontFamily) ? layer.fontFamily : 'Impact, "Arial Black", sans-serif',
    fontWeight: boundedNumber(layer.fontWeight, 900, 100, 900),
    fontSizePercent: boundedNumber(layer.fontSizePercent, 8, 5, 24),
    uppercase: layer.uppercase !== false,
    outline: layer.outline !== false,
    shadow: Boolean(layer.shadow),
    shadowColor: /^#[0-9a-f]{6}$/i.test(layer.shadowColor) ? layer.shadowColor : "#000000",
    shadowBlur: boundedNumber(layer.shadowBlur, 6, 0, 40),
    shadowOffsetX: boundedNumber(layer.shadowOffsetX, 2, -40, 40),
    shadowOffsetY: boundedNumber(layer.shadowOffsetY, 3, -40, 40),
    shadowAngle: boundedNumber(layer.shadowAngle, 56, 0, 360),
    shadowDistance: boundedNumber(layer.shadowDistance, 4, 0, 80),
    shadowOpacity: boundedNumber(layer.shadowOpacity, 1, 0, 1),
    glow: Boolean(layer.glow),
    glowColor: /^#[0-9a-f]{6}$/i.test(layer.glowColor) ? layer.glowColor : "#ff765f",
    glowBlur: boundedNumber(layer.glowBlur, 12, 0, 60),
    glowOpacity: boundedNumber(layer.glowOpacity, 0.8, 0, 1),
    captionStyle: ["black-pill", "white-pill"].includes(layer.captionStyle)
      ? layer.captionStyle
      : "classic",
    textPath: ["straight", "arc", "circle"].includes(layer.textPath) ? layer.textPath : "straight",
    curveAngle: boundedNumber(layer.curveAngle, 110, 25, 180),
    boxEnabled: Boolean(layer.boxEnabled),
    boxWidthPercent: boundedNumber(layer.boxWidthPercent, 0.8, 0.2, 0.96),
    boxHeightPercent: boundedNumber(layer.boxHeightPercent, 0.3, 0.08, 0.8),
    paddingPercent: boundedNumber(layer.paddingPercent, 0.06, 0, 0.3),
    verticalAlign: ["top", "middle", "bottom"].includes(layer.verticalAlign) ? layer.verticalAlign : "middle",
    boxColor: /^#[0-9a-f]{6}$/i.test(layer.boxColor) ? layer.boxColor : "#000000",
    boxOpacity: boundedNumber(layer.boxOpacity, 0.15, 0, 1),
    boxRadius: boundedNumber(layer.boxRadius, 0.18, 0, 0.5),
    gradient: Boolean(layer.gradient),
    gradientColor: /^#[0-9a-f]{6}$/i.test(layer.gradientColor) ? layer.gradientColor : "#ff765f",
    gradientType: layer.gradientType === "radial" ? "radial" : "linear",
    skewX: boundedNumber(layer.skewX, 0, -0.5, 0.5),
    skewY: boundedNumber(layer.skewY, 0, -0.5, 0.5),
    opacity: boundedNumber(layer.opacity, 1, 0, 1),
    blendMode: ["source-over", "multiply", "screen", "overlay", "difference"].includes(layer.blendMode)
      ? layer.blendMode
      : "source-over",
    isWatermark: Boolean(layer.isWatermark),
    lineSpacing: boundedNumber(layer.lineSpacing, 1.08, 0.8, 2.5),
    animation: ["bounce", "shake", "typewriter"].includes(layer.animation) ? layer.animation : "none",
    animationDurationMs: boundedNumber(layer.animationDurationMs, 900, 200, 5000),
    color: /^#[0-9a-f]{6}$/i.test(layer.color) ? layer.color : "#ffffff",
    strokeColor: /^#[0-9a-f]{6}$/i.test(layer.strokeColor) ? layer.strokeColor : "#000000",
    strokeWidth: boundedNumber(layer.strokeWidth, 10, 1, 30),
    align: ["left", "center", "right"].includes(layer.align) ? layer.align : "center",
    rotation: boundedNumber(layer.rotation, 0, -180, 180),
    startMs: boundedNumber(layer.startMs, 0, 0, 3_600_000),
    endMs: boundedNumber(layer.endMs, 3_600_000, 0, 3_600_000),
    ...(keyframes.length ? { keyframes } : {}),
  };
}

export function normalizeMemeSettings(settings) {
  if (
    !settings ||
    !Array.isArray(settings.textLayers) ||
    settings.textLayers.length > MAX_TEXT_LAYERS ||
    !Array.isArray(settings.strokes) ||
    settings.strokes.length > MAX_STROKES
  ) {
    throw new Error("The shared meme settings are invalid or too large.");
  }
  const imageLayers = settings.textLayers.filter((layer) => layer?.kind === "image");
  if (imageLayers.length > 12 ||
    imageLayers.reduce((total, layer) => total + (layer.imageDataUrl?.length ?? 0), 0) >
      MAX_IMAGE_LAYER_DATA) {
    throw new Error("The shared meme contains too much image sticker data.");
  }
  let pointCount = 0;
  const strokes = settings.strokes.map((stroke) => {
    if (!stroke || !Array.isArray(stroke.points) || !stroke.points.length) {
      throw new Error("The shared meme contains an invalid drawing layer.");
    }
    pointCount += stroke.points.length;
    if (pointCount > MAX_STROKE_POINTS) {
      throw new Error("The shared meme contains too much drawing data.");
    }
    return {
      id: typeof stroke.id === "string" ? stroke.id.slice(0, 100) : "stroke",
      color: /^#[0-9a-f]{6}$/i.test(stroke.color) ? stroke.color : "#ff765f",
      widthPercent: boundedNumber(stroke.widthPercent, 0.006, 0.001, 0.05),
      points: stroke.points.map((point) => ({
        x: boundedNumber(point?.x, 0.5, 0, 1),
        y: boundedNumber(point?.y, 0.5, 0, 1),
      })),
    };
  });
  const transform = settings.transform ?? {};
  const timeline = settings.timeline ?? {};
  return {
    textLayers: settings.textLayers.map(normalizeTextLayer),
    strokes,
    fontSizePercent: boundedNumber(settings.fontSizePercent, 8, 5, 24),
    transform: {
      zoom: boundedNumber(transform.zoom, 1, 1, 2),
      brightness: boundedNumber(transform.brightness, 100, 50, 150),
      contrast: boundedNumber(transform.contrast, 100, 50, 150),
      flipX: Boolean(transform.flipX),
    },
    effects: {
      pixelate: Boolean(settings.effects?.pixelate),
      contrastBoost: Boolean(settings.effects?.contrastBoost),
      chromaticAberration: Boolean(settings.effects?.chromaticAberration),
      noise: Boolean(settings.effects?.noise),
      chromaKey: Boolean(settings.effects?.chromaKey),
      chromaKeyColor: /^#[0-9a-f]{6}$/i.test(settings.effects?.chromaKeyColor)
        ? settings.effects.chromaKeyColor
        : "#00ff00",
      chromaKeyTolerance: boundedNumber(settings.effects?.chromaKeyTolerance, 90, 0, 255),
    },
    timeline: {
      startMs: boundedNumber(timeline.startMs, 0, 0, 3_600_000),
      endMs: boundedNumber(timeline.endMs, 0, 0, 3_600_000),
      speed: boundedNumber(timeline.speed, 1, 0.25, 4),
      reverse: Boolean(timeline.reverse),
    },
    gifOptions: {
      frameOrder: Array.isArray(settings.gifOptions?.frameOrder)
        ? settings.gifOptions.frameOrder.slice(0, 240)
          .filter((index) => Number.isInteger(index) && index >= 0 && index < 120)
        : [],
      loopCount: boundedNumber(settings.gifOptions?.loopCount, 0, 0, 100),
      pingPong: Boolean(settings.gifOptions?.pingPong),
      glitchTransitions: Boolean(settings.gifOptions?.glitchTransitions),
      glitchEvery: boundedNumber(settings.gifOptions?.glitchEvery, 8, 2, 30),
    },
    includeSourceAudio: Boolean(settings.includeSourceAudio),
    outputPreset: OUTPUT_PRESETS.has(settings.outputPreset) ? settings.outputPreset : "original",
    gifColorCount: [128, 192, 256].includes(Number(settings.gifColorCount))
      ? Number(settings.gifColorCount)
      : 256,
    gifDithering: Boolean(settings.gifDithering),
    imageOutputFormat: ["auto", "image/png", "image/jpeg", "image/webp", "image/gif"].includes(settings.imageOutputFormat)
      ? settings.imageOutputFormat
      : "auto",
    imageOutputQuality: boundedNumber(settings.imageOutputQuality, 0.9, 0.5, 1),
    videoOutputFormat: ["webm", "mp4"].includes(settings.videoOutputFormat)
      ? settings.videoOutputFormat
      : "gif",
  };
}

export function createMemeShareUrl({ sourceUrl, title, provider, settings }, currentUrl = globalThis.location.href) {
  const payload = createSharePayload({ sourceUrl, title, provider, settings });
  const token = `lz1.${LZString.compressToEncodedURIComponent(JSON.stringify(payload))}`;
  return createShareUrl(token, "share", currentUrl);
}

export async function createEncryptedMemeShareUrl(
  data,
  password,
  currentUrl = globalThis.location.href,
) {
  if (typeof password !== "string" || password.trim().length < 12) {
    throw new Error("Choose a passphrase with at least 12 non-space characters.");
  }
  const serialized = JSON.stringify(createSharePayload(data));
  if (serialized.length > MAX_SHARE_PAYLOAD_LENGTH) {
    throw new Error("This edit contains too much data to encrypt into a share link.");
  }
  if (!globalThis.crypto?.getRandomValues) {
    throw new Error("Web Crypto is unavailable in this browser.");
  }
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveShareKey(password, salt, ["encrypt"]);
  const compressed = LZString.compressToUint8Array(serialized);
  const ciphertext = await globalThis.crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    compressed,
  );
  const envelope = JSON.stringify({
    version: 1,
    salt: encodeBytesBase64Url(salt),
    iv: encodeBytesBase64Url(iv),
    ciphertext: encodeBytesBase64Url(new Uint8Array(ciphertext)),
  });
  const token = `enc1.${encodeBytesBase64Url(new TextEncoder().encode(envelope))}`;
  return createShareUrl(token, "secure", currentUrl, MAX_ENCRYPTED_SHARE_LENGTH);
}

export async function decryptMemeShareToken(token, password) {
  if (typeof token !== "string" || !token.startsWith("enc1.") || token.length > MAX_ENCRYPTED_SHARE_LENGTH) {
    throw new Error("This encrypted share link is invalid or too large.");
  }
  if (typeof password !== "string" || !password.trim()) {
    throw new Error("Enter the passphrase used to protect this link.");
  }
  let envelope;
  try {
    envelope = JSON.parse(new TextDecoder().decode(decodeBase64UrlBytes(token.slice(5))));
  } catch (cause) {
    throw new Error("The encrypted share link is malformed.", { cause });
  }
  if (envelope?.version !== 1 || typeof envelope.salt !== "string" ||
    typeof envelope.iv !== "string" || typeof envelope.ciphertext !== "string") {
    throw new Error("The encrypted share link has an unsupported format.");
  }
  const salt = decodeBase64UrlBytes(envelope.salt);
  const iv = decodeBase64UrlBytes(envelope.iv);
  const ciphertext = decodeBase64UrlBytes(envelope.ciphertext);
  if (salt.length !== 16 || iv.length !== 12 || ciphertext.length > MAX_SHARE_PAYLOAD_LENGTH) {
    throw new Error("The encrypted share link contains invalid cryptographic data.");
  }
  try {
    const key = await deriveShareKey(password, salt, ["decrypt"]);
    const compressed = await globalThis.crypto.subtle.decrypt(
      { name: "AES-GCM", iv },
      key,
      ciphertext,
    );
    const serialized = LZString.decompressFromUint8Array(new Uint8Array(compressed));
    if (typeof serialized !== "string" || serialized.length > MAX_SHARE_PAYLOAD_LENGTH) {
      throw new Error("The decrypted share data is invalid or too large.");
    }
    return createSharedItem(JSON.parse(serialized));
  } catch (cause) {
    throw new Error("Could not decrypt this link. Check the passphrase and try again.", { cause });
  }
}

export function readMemeShareFromHash(hash = globalThis.location?.hash ?? "") {
  const params = new URLSearchParams(hash.split("?").slice(1).join("?"));
  const encryptedToken = params.get("secure");
  if (encryptedToken) {
    if (!encryptedToken.startsWith("enc1.") || encryptedToken.length > MAX_ENCRYPTED_SHARE_LENGTH) {
      return {
        item: null,
        settings: null,
        encryptedToken: "",
        error: "Encrypted share link is invalid or too large.",
      };
    }
    return { item: null, settings: null, error: "", encryptedToken };
  }
  const token = params.get("share");
  if (!token) return { item: null, settings: null, error: "" };
  try {
    if (token.length > MAX_SHARE_LENGTH) throw new Error("This share link is too large.");
    const serialized = token.startsWith("lz1.")
      ? LZString.decompressFromEncodedURIComponent(token.slice(4))
      : decodeBase64Url(token);
    if (typeof serialized !== "string") {
      throw new Error("This share link could not be decompressed.");
    }
    if (serialized.length > MAX_SHARE_PAYLOAD_LENGTH) {
      throw new Error("This share link contains too much editor data.");
    }
    return createSharedItem(JSON.parse(serialized));
  } catch (cause) {
    return {
      item: null,
      settings: null,
      error: `Shared meme could not be opened. ${cause instanceof Error ? cause.message : String(cause)}`,
    };
  }
}
