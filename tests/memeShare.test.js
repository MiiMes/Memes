import assert from "node:assert/strict";
import test from "node:test";
import {
  createEncryptedMemeShareUrl,
  createMemeShareUrl,
  decryptMemeShareToken,
  readMemeShareFromHash,
} from "../src/ui/services/memeShare.js";

const settings = {
  textLayers: Array.from({ length: 20 }, (_, index) => ({
    id: `caption-${index}`,
    label: "Caption",
    text: "A deliberately repetitive caption for checking compression",
    position: "custom",
    x: 0.4,
    y: 0.6,
    lineSpacing: 1.5,
    captionStyle: "black-pill",
    keyframes: [{ timeMs: 200, x: 0.2, y: 0.8 }],
  })),
  strokes: [{
    id: "stroke",
    color: "#ff765f",
    widthPercent: 0.006,
    points: [{ x: 0.1, y: 0.2 }, { x: 0.3, y: 0.4 }],
  }],
  fontSizePercent: 8,
  transform: { zoom: 1.2, brightness: 110, contrast: 95, flipX: true },
  timeline: { startMs: 100, endMs: 900, speed: 1.5, reverse: false },
  outputPreset: "square",
  gifColorCount: 192,
  gifDithering: true,
  videoOutputFormat: "gif",
  imageOutputFormat: "image/webp",
  imageOutputQuality: 0.75,
  gifOptions: {
    frameOrder: [2, 0, 0, 1],
    loopCount: 3,
    pingPong: true,
    glitchTransitions: true,
    glitchEvery: 12,
  },
  includeSourceAudio: true,
  effects: {
    pixelate: true,
    contrastBoost: true,
    chromaticAberration: false,
    noise: true,
    chromaKey: true,
    chromaKeyColor: "#00ff44",
    chromaKeyTolerance: 120,
  },
};

test("compressed share links round-trip all bounded editor settings", () => {
  const url = createMemeShareUrl({
    sourceUrl: "https://media.example.test/source.gif",
    title: "Shared edit",
    provider: "test",
    settings,
  }, "https://miimes.example.test/Memes/");
  const opened = readMemeShareFromHash(new URL(url).hash);

  assert.equal(opened.error, "");
  assert.equal(opened.item.title, "Shared edit");
  assert.equal(opened.item.imageUrl, "https://media.example.test/source.gif");
  assert.equal(opened.settings.textLayers[0].text, settings.textLayers[0].text);
  assert.equal(opened.settings.textLayers[0].lineSpacing, 1.5);
  assert.equal(opened.settings.textLayers[0].captionStyle, "black-pill");
  assert.deepEqual(opened.settings.textLayers[0].keyframes, settings.textLayers[0].keyframes);
  assert.deepEqual(opened.settings.strokes, settings.strokes);
  assert.deepEqual(opened.settings.transform, settings.transform);
  assert.deepEqual(opened.settings.effects, settings.effects);
  assert.deepEqual(opened.settings.gifOptions, settings.gifOptions);
  assert.equal(opened.settings.includeSourceAudio, true);
  assert.equal(opened.settings.imageOutputFormat, "image/webp");
  assert.equal(opened.settings.imageOutputQuality, 0.75);
  assert.equal(opened.settings.textLayers[0].animation, "none");
  assert.ok(url.includes("share=lz1."));
});

test("encrypted share links hide settings and unlock only with the passphrase", async () => {
  const url = await createEncryptedMemeShareUrl({
    sourceUrl: "https://media.example.test/source.gif",
    title: "Secret edit",
    provider: "test",
    settings,
  }, "correct horse battery staple", "https://miimes.example.test/Memes/");
  const pending = readMemeShareFromHash(new URL(url).hash);
  const opened = await decryptMemeShareToken(pending.encryptedToken, "correct horse battery staple");

  assert.equal(pending.item, null);
  assert.equal(pending.error, "");
  assert.ok(pending.encryptedToken);
  assert.equal(url.includes("Secret%20edit"), false);
  assert.equal(opened.item.title, "Secret edit");
  assert.equal(opened.settings.outputPreset, "square");
  await assert.rejects(
    decryptMemeShareToken(pending.encryptedToken, "wrong passphrase"),
    /Could not decrypt/,
  );
});

test("encrypted share links require a strong passphrase", async () => {
  await assert.rejects(
    createEncryptedMemeShareUrl({
      sourceUrl: "https://media.example.test/source.gif",
      title: "Edit",
      settings,
    }, "short", "https://miimes.example.test/Memes/"),
    /at least 12/,
  );
});

test("share reader continues to open legacy base64url links", () => {
  const payload = {
    version: 1,
    sourceUrl: "https://media.example.test/legacy.gif",
    title: "Legacy edit",
    provider: "test",
    settings,
  };
  const token = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const opened = readMemeShareFromHash(`#/editor?share=${token}`);

  assert.equal(opened.error, "");
  assert.equal(opened.item.title, "Legacy edit");
  assert.equal(opened.settings.outputPreset, "square");
});

test("compressed share links preserve the MP4 export preference", () => {
  const url = createMemeShareUrl({
    sourceUrl: "https://media.example.test/source.mp4",
    title: "Video edit",
    provider: "test",
    settings: { ...settings, videoOutputFormat: "mp4" },
  }, "https://miimes.example.test/Memes/");
  const opened = readMemeShareFromHash(new URL(url).hash);

  assert.equal(opened.error, "");
  assert.equal(opened.settings.videoOutputFormat, "mp4");
});

test("compressed share links preserve image sticker layers when they fit", () => {
  const imageDataUrl = "data:image/png;base64,AAAA";
  const url = createMemeShareUrl({
    sourceUrl: "https://media.example.test/source.gif",
    title: "Sticker edit",
    provider: "test",
    settings: {
      ...settings,
      textLayers: [{
        id: "local-sticker",
        label: "sticker.png",
        kind: "image",
        text: "",
        imageDataUrl,
      }],
    },
  }, "https://miimes.example.test/Memes/");
  const opened = readMemeShareFromHash(new URL(url).hash);

  assert.equal(opened.error, "");
  assert.equal(opened.settings.textLayers[0].imageDataUrl, imageDataUrl);
});

test("compressed share links preserve advanced text layer styling", () => {
  const layer = {
    id: "styled-caption",
    label: "Caption",
    text: "A colorful curved caption",
    position: "custom",
    textPath: "arc",
    curveAngle: 145,
    boxEnabled: true,
    boxWidthPercent: 0.72,
    boxHeightPercent: 0.4,
    paddingPercent: 0.12,
    verticalAlign: "bottom",
    gradient: true,
    gradientColor: "#22aa55",
    gradientType: "radial",
    glow: true,
    glowColor: "#ff765f",
    glowBlur: 24,
    shadowAngle: 120,
    shadowOpacity: 0.65,
    skewX: 0.2,
    skewY: -0.1,
    opacity: 0.8,
    blendMode: "screen",
    isWatermark: true,
  };
  const url = createMemeShareUrl({
    sourceUrl: "https://media.example.test/source.gif",
    title: "Styled edit",
    settings: { ...settings, textLayers: [layer] },
  }, "https://miimes.example.test/Memes/");
  const opened = readMemeShareFromHash(new URL(url).hash);
  const restored = opened.settings.textLayers[0];

  assert.equal(opened.error, "");
  for (const key of [
    "textPath", "curveAngle", "boxEnabled", "boxWidthPercent", "boxHeightPercent",
    "paddingPercent", "verticalAlign", "gradient", "gradientColor", "gradientType",
    "glow", "glowColor", "glowBlur", "shadowAngle", "shadowOpacity",
    "skewX", "skewY", "opacity", "blendMode", "isWatermark",
  ]) {
    assert.equal(restored[key], layer[key], `expected ${key} to round-trip`);
  }
});
