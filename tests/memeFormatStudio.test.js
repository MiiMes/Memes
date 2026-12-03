import test from "node:test";
import assert from "node:assert/strict";
import {
  MEME_FORMATS,
  createBlankTemplateFile,
  getMemeFormatDimensions,
  normalizeBlankTemplateAnchors,
  readBlankTemplateFile,
  renderNewsTickerGif,
  renderMemeFormat,
  renderRpgTypewriterGif,
  wordToElementTiles,
} from "../src/ui/services/memeFormatStudio.js";

test("the format studio exposes every requested community layout with fixed output dimensions", () => {
  assert.deepEqual(MEME_FORMATS.map(({ id }) => id), [
    "social",
    "demotivational",
    "tier",
    "alignment",
    "two-choice",
    "brain",
    "news",
    "rpg",
    "music",
    "sign",
    "blank",
    "political-compass",
    "periodic-word",
    "monster-card",
    "tabletop-card",
    "dating-profile",
    "retro-error",
    "game-review",
    "contribution-graph",
    "wiki-history",
    "code-error",
    "notification",
    "audio-wrapped",
    "speedrun-split",
    "property-card",
    "split-flap",
  ]);
  assert.deepEqual(getMemeFormatDimensions("alignment"), { width: 1200, height: 1200 });
  assert.deepEqual(getMemeFormatDimensions("split-flap"), { width: 1400, height: 760 });
  assert.equal(getMemeFormatDimensions("toString"), null);
});

test("periodic word tiles use real symbols when possible and preserve unmatched letters", () => {
  assert.deepEqual(wordToElementTiles("CaFe"), [
    { symbol: "Ca", atomicNumber: 20, isElement: true },
    { symbol: "Fe", atomicNumber: 26, isElement: true },
  ]);
  assert.deepEqual(wordToElementTiles("XyZ"), [
    { symbol: "X", atomicNumber: null, isElement: false },
    { symbol: "Y", atomicNumber: 39, isElement: true },
    { symbol: "Z", atomicNumber: null, isElement: false },
  ]);
});

test("each still-image community format renders a PNG without optional source art", async () => {
  const context = {
    save() {},
    restore() {},
    clearRect() {},
    fillRect() {},
    drawImage() {},
    fillText() {},
    strokeText() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    arcTo() {},
    closePath() {},
    fill() {},
    stroke() {},
    strokeRect() {},
    clip() {},
    translate() {},
    rotate() {},
    measureText(text) { return { width: String(text).length * 10 }; },
    createLinearGradient() { return { addColorStop() {} }; },
  };
  const previousDocument = globalThis.document;
  globalThis.document = {
    createElement: () => {
      const canvas = {
        width: 0,
        height: 0,
        getContext: () => context,
        toBlob: (callback, type) => callback(new Blob(["rendered"], { type })),
      };
      context.canvas = canvas;
      return canvas;
    },
  };
  try {
    for (const { id } of MEME_FORMATS.filter(({ id }) => id !== "blank")) {
      const image = await renderMemeFormat(id);
      assert.equal(image.type, "image/png", `${id} should render PNG`);
      assert.ok(image.size > 0, `${id} should produce image data`);
    }
    const blank = await renderMemeFormat("blank");
    assert.equal(blank.type, "image/png");
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
});

test("blank-template anchors are bounded and limited", () => {
  assert.deepEqual(normalizeBlankTemplateAnchors([{
    id: "anchor",
    label: "Caption",
    text: "Hello",
    x: -1,
    y: 2,
    width: 4,
    height: 0,
  }]), [{
    id: "anchor",
    label: "Caption",
    text: "Hello",
    x: 0,
    y: 1,
    width: 1,
    height: 0.03,
  }]);
  assert.throws(() => normalizeBlankTemplateAnchors(Array(13).fill({})), /up to 12/);
});

test("blank-template JSON round-trips the embedded image and normalized anchors", async () => {
  const image = new Blob(["image-data"], { type: "image/png" });
  const file = await createBlankTemplateFile(image, [{
    label: "Top caption",
    text: "Example text",
    x: 0.5,
    y: 0.2,
    width: 0.8,
    height: 0.15,
  }], "Test template");
  const result = await readBlankTemplateFile(file);
  assert.equal(result.title, "Test template");
  assert.equal(result.imageBlob.type, "image/png");
  assert.equal(await result.imageBlob.text(), "image-data");
  assert.equal(result.anchors[0].label, "Top caption");
  await assert.rejects(renderMemeFormat("toString"), /supported meme format/);
});

test("RPG dialogue and breaking-news ticker export animated GIFs", async () => {
  const context = {
    save() {},
    restore() {},
    clearRect() {},
    drawImage() {},
    fillText() {},
    beginPath() {},
    rect() {},
    clip() {},
    measureText(text) { return { width: text.length * 8 }; },
    getImageData(_x, _y, width, height) {
      const data = new Uint8ClampedArray(width * height * 4);
      for (let index = 0; index < data.length; index += 4) {
        data[index] = (index / 4) % 255;
        data[index + 1] = 90;
        data[index + 2] = 140;
        data[index + 3] = 255;
      }
      return { data };
    },
  };
  const previousDocument = globalThis.document;
  const previousCreateImageBitmap = globalThis.createImageBitmap;
  globalThis.document = {
    createElement: () => ({ width: 0, height: 0, getContext: () => context }),
  };
  globalThis.createImageBitmap = async () => ({ width: 8, height: 8, close() {} });
  try {
    const background = new Blob(["background"], { type: "image/png" });
    const dialogue = await renderRpgTypewriterGif(background, "Hello, world");
    const ticker = await renderNewsTickerGif(background, "Top stories today");
    assert.equal(dialogue.type, "image/gif");
    assert.equal(ticker.type, "image/gif");
    assert.ok(dialogue.size > 0);
    assert.ok(ticker.size > 0);
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
    if (previousCreateImageBitmap === undefined) delete globalThis.createImageBitmap;
    else globalThis.createImageBitmap = previousCreateImageBitmap;
  }
});
